import { apiKey } from "@better-auth/api-key";
import { sanitizeDisplayName, validateDisplayName } from "@openrift/shared/display-name";
import { HOUR_MS } from "@openrift/shared/format-date";
import { validateProfileBio } from "@openrift/shared/profile-bio";
import { validateRiotId } from "@openrift/shared/riot-id";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { emailOTP } from "better-auth/plugins/email-otp";
import type { Dialect, Kysely } from "kysely";

import type { createConfig } from "./config.js";
import { isLocalDevOrigin, matchOrigin } from "./cors.js";
import type { Database } from "./db/tables.js";
import { createRepos, createTransact } from "./deps.js";
import type { createEmailSender } from "./email.js";
import { emailMessages } from "./emails/messages.js";
import { displayLocaleFromRequest } from "./lib/display-locale.js";
import { collectionsRepo } from "./modules/collections/repositories/collections.js";
import { dropLiveSpotsOfUser } from "./modules/tournaments/services/participant-drops.js";
import { userPreferencesRepo } from "./modules/users/repositories/user-preferences.js";
import { usersRepo } from "./modules/users/repositories/users.js";

export function createAuth(deps: {
  config: ReturnType<typeof createConfig>;
  db: Kysely<Database>;
  dialect: Dialect;
  sendEmail: ReturnType<typeof createEmailSender>;
}) {
  const { config, db, dialect, sendEmail } = deps;

  const auth = betterAuth({
    database: { dialect, type: "postgres" },
    basePath: "/api/auth",
    // Keys are created through /api/v1/me/api-keys, which sets their scopes and enforces the cap.
    disabledPaths: ["/api-key/create", "/api-key/update"],
    // The app's own limiter in app.ts keys on x-real-ip; better-auth's would bucket every visitor together.
    rateLimit: { enabled: false },
    secret: config.auth.secret,
    socialProviders: {
      ...(config.auth.google && { google: config.auth.google }),
      ...(config.auth.discord && { discord: config.auth.discord }),
    },
    plugins: [
      emailOTP({
        async sendVerificationOTP({ email, otp, type }, ctx) {
          const locale =
            displayLocaleFromRequest(ctx?.request) ??
            (await userPreferencesRepo(db).getDisplayLocaleByEmail(email)) ??
            "en";
          const messages = emailMessages(locale);
          await sendEmail({
            to: email,
            subject: messages.otpSubject(type),
            html: `
            <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; padding: 24px;" lang="${messages.htmlLang}">
              <h2 style="margin: 0 0 16px;">${messages.otpHeading}</h2>
              <p style="font-size: 32px; font-weight: bold; letter-spacing: 0.3em; margin: 16px 0;">${otp}</p>
              <p style="color: #71717a; font-size: 14px;">${messages.otpExpiryNote}</p>
            </div>
          `,
          });
        },
        otpLength: 6,
        expiresIn: 300,
        sendVerificationOnSignUp: true,
        changeEmail: {
          enabled: true,
          verifyCurrentEmail: true,
        },
        overrideDefaultEmailVerification: true,
      }),
      apiKey({
        // Resolves a session for the key's owner on every better-auth endpoint;
        // apiKeyGate limits where that session may be used.
        enableSessionForAPIKeys: true,
        defaultPrefix: "orift_",
        maximumNameLength: 120,
        startingCharactersConfig: { charactersLength: 12 },
        // Plugin default is 10 requests per day, far too tight for upload scripts.
        rateLimit: {
          enabled: true,
          timeWindow: HOUR_MS,
          maxRequests: 1000,
        },
        schema: {
          apikey: {
            modelName: "api_keys",
            fields: {
              configId: "config_id",
              referenceId: "reference_id",
              refillInterval: "refill_interval",
              refillAmount: "refill_amount",
              lastRefillAt: "last_refill_at",
              rateLimitEnabled: "rate_limit_enabled",
              rateLimitTimeWindow: "rate_limit_time_window",
              rateLimitMax: "rate_limit_max",
              requestCount: "request_count",
              lastRequest: "last_request",
              expiresAt: "expires_at",
              createdAt: "created_at",
              updatedAt: "updated_at",
            },
          },
        },
      }),
    ],
    emailVerification: {
      autoSignInAfterVerification: true,
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      async onExistingUserSignUp({ user }) {
        if (!user.emailVerified) {
          await auth.api.sendVerificationOTP({
            body: { email: user.email, type: "email-verification" },
          });
        }
      },
    },
    user: {
      changeEmail: {
        enabled: true,
      },
      deleteUser: {
        enabled: true,
        // Runs outside better-auth's delete; spots dropped before a failed delete stay dropped.
        async beforeDelete(user) {
          await dropLiveSpotsOfUser(createRepos(db), createTransact(db), user.id);
        },
      },
      additionalFields: {
        // Self-reported, unverified display data; validated in the update hook below.
        riotId: {
          type: "string",
          required: false,
          input: true,
          fieldName: "riot_id",
        },
        bio: {
          type: "string",
          required: false,
          input: true,
        },
        profileShowRiotId: {
          type: "boolean",
          required: false,
          input: true,
          fieldName: "is_profile_riot_id_shown",
        },
        profileShowCollection: {
          type: "boolean",
          required: false,
          input: true,
          fieldName: "is_profile_collection_shown",
        },
        profileShowLastActive: {
          type: "boolean",
          required: false,
          input: true,
          fieldName: "is_profile_last_active_shown",
        },
        profileShowReferralTier: {
          type: "boolean",
          required: false,
          input: true,
          fieldName: "is_profile_referral_tier_shown",
        },
      },
      fields: {
        emailVerified: "email_verified",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
      modelName: "users",
    },
    session: {
      expiresIn: 60 * 60 * 24 * 365,
      updateAge: 60 * 60 * 24,
      cookieCache: {
        enabled: true,
        maxAge: 5 * 60,
      },
      fields: {
        userId: "user_id",
        expiresAt: "expires_at",
        ipAddress: "ip_address",
        userAgent: "user_agent",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
      modelName: "sessions",
    },
    account: {
      accountLinking: {
        // Deliberate: linking requires an existing session, so a differing social-provider
        // email (e.g. a work Gmail) does not create an account-takeover vector.
        allowDifferentEmails: true,
      },
      fields: {
        userId: "user_id",
        accountId: "account_id",
        providerId: "provider_id",
        accessToken: "access_token",
        refreshToken: "refresh_token",
        accessTokenExpiresAt: "access_token_expires_at",
        refreshTokenExpiresAt: "refresh_token_expires_at",
        idToken: "id_token",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
      modelName: "accounts",
    },
    verification: {
      fields: {
        expiresAt: "expires_at",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
      modelName: "verifications",
    },
    databaseHooks: {
      session: {
        create: {
          async before(session) {
            if (await usersRepo(db).isStoreAccount(session.userId)) {
              throw new APIError("FORBIDDEN", {
                code: "STORE_ACCOUNT",
                message: "Nobody can sign in to a store's account",
              });
            }
          },
        },
      },
      user: {
        create: {
          // oxlint-disable-next-line typescript/require-await -- better-auth hook signature requires Promise return
          async before(user) {
            const fallback = typeof user.email === "string" ? user.email.split("@")[0] : "";
            const cleaned = sanitizeDisplayName(user.name, fallback ?? "");
            // An invalid riotId is dropped; signup still succeeds.
            const riot = validateRiotId(user.riotId);
            const riotId = riot.ok ? riot.value : null;
            if (cleaned === user.name && riotId === (user.riotId ?? null)) {
              return;
            }
            return { data: { ...user, name: cleaned, riotId } };
          },
          async after(user) {
            const collections = collectionsRepo(db);
            await collections.ensureInbox(user.id);
            await collections.create({
              userId: user.id,
              groupId: null,
              name: "Binder",
              description: null,
              isInbox: false,
              sortOrder: 1,
            });
          },
        },
        update: {
          // oxlint-disable-next-line typescript/require-await -- better-auth hook signature requires Promise return
          async before(user) {
            const updates: { name?: string; riotId?: string | null; bio?: string | null } = {};
            // better-auth passes every top-level field, absent ones as
            // undefined, so presence alone does not mean a change.
            if (user.name !== undefined) {
              const result = validateDisplayName(user.name);
              if (!result.ok) {
                throw new APIError("BAD_REQUEST", {
                  code: "INVALID_NAME",
                  message: result.reason,
                });
              }
              if (result.value !== user.name) {
                updates.name = result.value;
              }
            }
            if (user.riotId !== undefined) {
              const result = validateRiotId(user.riotId);
              if (!result.ok) {
                throw new APIError("BAD_REQUEST", {
                  code: "INVALID_RIOT_ID",
                  message: result.reason,
                });
              }
              // An empty submission normalizes to null, clearing the field.
              if (result.value !== user.riotId) {
                updates.riotId = result.value;
              }
            }
            if (user.bio !== undefined) {
              const result = validateProfileBio(user.bio);
              if (!result.ok) {
                throw new APIError("BAD_REQUEST", {
                  code: "INVALID_BIO",
                  message: result.reason,
                });
              }
              if (result.value !== user.bio) {
                updates.bio = result.value;
              }
            }
            if (Object.keys(updates).length === 0) {
              return;
            }
            return { data: { ...user, ...updates } };
          },
        },
      },
    },
    advanced: {
      defaultCookieAttributes: {
        sameSite: "lax",
        secure: !config.isDev,
      },
    },
    trustedOrigins: (request) => {
      const origin = request?.headers.get("origin");
      if (origin && matchOrigin(origin, config.corsOrigin)) {
        return [origin];
      }
      // In dev, trust local devices (LAN IP) so they can sign in without adding their
      // rotating IPs to CORS_ORIGIN.
      if (config.isDev && origin && isLocalDevOrigin(origin)) {
        return [origin];
      }
      return config.corsOrigin?.split(",").map((s) => s.trim()) ?? [];
    },
  });

  return auth;
}
