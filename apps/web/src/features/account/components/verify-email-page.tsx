import { ParaglideMessage } from "@inlang/paraglide-js-react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouter, getRouteApi } from "@tanstack/react-router";
import { useState } from "react";

import { AuthPageLayout } from "@/components/layout/auth-page-layout";
import { PROSE_MARKUP } from "@/components/message-markup";
import { Button } from "@/components/ui/button";
import { TextLink } from "@/components/ui/text-link";
import { AuthFormCard } from "@/features/account/components/auth-form-shell";
import { OtpCodeStep } from "@/features/account/components/otp-code-step";
import { OTP_LENGTH } from "@/features/account/lib/account-validation";
import { authClient } from "@/features/account/lib/auth-client";
import { routeTemplate, trackSignupComplete } from "@/lib/analytics";
import { otpErrorMessage } from "@/lib/auth-errors";
import { SIGNED_IN_HOME } from "@/lib/auth-session";
import { m } from "@/paraglide/messages.js";
import { enterAsSignedIn } from "@/stores/leave-as-signed-out";

const routeApi = getRouteApi("/_app/verify-email");

export function VerifyEmailPage() {
  const { email, redirect: redirectTo } = routeApi.useSearch();
  const navigate = useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [otp, setOtp] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState("");

  async function handleVerify(code: string) {
    if (code.length < OTP_LENGTH) {
      return;
    }
    setVerifying(true);
    setError("");
    const result = await authClient.emailOtp.verifyEmail({ email, otp: code }).catch(() => null);
    setVerifying(false);
    if (!result) {
      setError(m.auth_verify_failed());
      return;
    }
    if (result.error) {
      setError(otpErrorMessage(result.error));
      return;
    }
    trackSignupComplete(
      "email",
      routeTemplate(redirectTo, (pathname) => router.matchRoutes(pathname)),
    );
    await enterAsSignedIn(queryClient, result.data?.user?.id);
    void navigate({ to: (redirectTo as "/collections") ?? SIGNED_IN_HOME });
  }

  async function handleResend() {
    setResending(true);
    setError("");
    const result = await authClient.emailOtp
      .sendVerificationOtp({ email, type: "email-verification" })
      .catch(() => null);
    setResending(false);
    if (!result) {
      setError(m.auth_verify_resend_failed());
    }
  }

  return (
    <AuthPageLayout size="2xl">
      <AuthFormCard
        layout="single"
        title={m.auth_verify_title()}
        subtitle={
          <ParaglideMessage
            message={m.auth_verify_intro}
            inputs={{ email }}
            markup={PROSE_MARKUP}
          />
        }
      >
        <OtpCodeStep
          error={error}
          otp={otp}
          onOtpChange={setOtp}
          onComplete={(code) => void handleVerify(code)}
          autoFocusOnMount
          submit={
            <Button
              pending={verifying}
              className="w-full"
              disabled={otp.length < OTP_LENGTH || verifying}
              onClick={() => void handleVerify(otp)}
            >
              {m.auth_verify_submit()}
            </Button>
          }
          actions={
            <Button
              pending={resending}
              type="button"
              variant="link-muted"
              inertUntilHydrated
              disabled={resending}
              onClick={() => void handleResend()}
            >
              {m.auth_verify_resend()}
            </Button>
          }
        />
        <p className="text-muted-foreground text-center text-sm">
          <TextLink
            variant="muted"
            render={
              <Link
                rel="nofollow"
                to="/login"
                search={{ redirect: redirectTo, email: undefined }}
              />
            }
          >
            {m.auth_back_to_login()}
          </TextLink>
        </p>
      </AuthFormCard>
    </AuthPageLayout>
  );
}
