import { ParaglideMessage } from "@inlang/paraglide-js-react";
import { Link, useNavigate, getRouteApi } from "@tanstack/react-router";
import { useRef, useState } from "react";

import { AuthPageLayout } from "@/components/layout/auth-page-layout";
import { PROSE_MARKUP } from "@/components/message-markup";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { TextLink } from "@/components/ui/text-link";
import { AccountForm, AccountFormSubmit } from "@/features/account/components/account-form";
import { AuthFormCard } from "@/features/account/components/auth-form-shell";
import { FormInputField } from "@/features/account/components/form-input-field";
import { OtpCodeStep } from "@/features/account/components/otp-code-step";
import {
  isEmailAddress,
  OTP_LENGTH,
  PASSWORD_MIN_LENGTH,
} from "@/features/account/lib/account-validation";
import { authClient } from "@/features/account/lib/auth-client";
import { formText } from "@/features/account/lib/form-data";
import { isPlainClick } from "@/features/account/lib/plain-click";
import { otpErrorMessage, requestOtpErrorMessage } from "@/lib/auth-errors";
import { m } from "@/paraglide/messages.js";

const routeApi = getRouteApi("/_app/reset-password");

export function ResetPasswordPage() {
  const { email: initialEmail } = routeApi.useSearch();
  const { emailPlaceholder } = routeApi.useLoaderData();
  const navigate = useNavigate();

  // A prefilled email does not skip to the code step: that step says a code was
  // sent, which only `handleSendCode` can make true.
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState(initialEmail);
  const emailForm = useRef<HTMLFormElement>(null);
  const [emailError, setEmailError] = useState("");

  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [passwordErrors, setPasswordErrors] = useState<{
    newPassword?: string;
    confirmPassword?: string;
  }>({});
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);

  async function handleSendCode(form: HTMLFormElement) {
    const trimmed = formText(form, "email").trim();
    setEmail(trimmed);
    if (!isEmailAddress(trimmed)) {
      setEmailError(m.auth_reset_email_invalid());
      return;
    }
    setEmailError("");
    setLoading(true);
    const result = await authClient.emailOtp
      .sendVerificationOtp({ email: trimmed, type: "forget-password" })
      .catch(() => null);
    setLoading(false);
    if (!result) {
      setEmailError(m.auth_reset_send_failed());
      return;
    }
    if (result.error) {
      setEmailError(requestOtpErrorMessage(result.error));
      return;
    }
    setStep("code");
  }

  async function handleResend() {
    setResending(true);
    setError("");
    const result = await authClient.emailOtp
      .sendVerificationOtp({ email: email.trim(), type: "forget-password" })
      .catch(() => null);
    setResending(false);
    if (!result) {
      setError(m.auth_reset_send_failed());
      return;
    }
    if (result.error) {
      setError(requestOtpErrorMessage(result.error));
    }
  }

  async function handleReset(form: HTMLFormElement) {
    const newPassword = formText(form, "newPassword");
    const confirmPassword = formText(form, "confirmPassword");
    setError("");
    if (newPassword.length < PASSWORD_MIN_LENGTH) {
      setPasswordErrors({ newPassword: m.auth_password_min() });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordErrors({ confirmPassword: m.auth_reset_password_mismatch() });
      return;
    }
    setPasswordErrors({});
    setLoading(true);
    const result = await authClient.emailOtp
      .resetPassword({ email: email.trim(), otp, password: newPassword })
      .catch(() => null);
    setLoading(false);
    if (!result) {
      setError(m.auth_reset_failed());
      return;
    }
    if (result.error) {
      setError(otpErrorMessage(result.error));
      return;
    }
    void navigate({ to: "/login", search: { redirect: undefined, email: email.trim() } });
  }

  return (
    <AuthPageLayout size="2xl">
      <AuthFormCard
        layout="single"
        title={m.auth_reset_title()}
        subtitle={
          step === "email" ? (
            m.auth_reset_intro()
          ) : (
            <ParaglideMessage
              message={m.auth_reset_code_intro}
              inputs={{ email: email.trim() }}
              markup={PROSE_MARKUP}
            />
          )
        }
      >
        {step === "email" ? (
          <AccountForm
            ref={emailForm}
            onSubmit={(event) => void handleSendCode(event.currentTarget)}
          >
            <FieldGroup>
              {emailError && <FieldError>{emailError}</FieldError>}
              <Field>
                <FieldLabel htmlFor="reset-email">{m.auth_reset_email_label()}</FieldLabel>
                <Input
                  id="reset-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder={emailPlaceholder}
                  defaultValue={initialEmail}
                  aria-invalid={Boolean(emailError)}
                  // oxlint-disable-next-line jsx-a11y/no-autofocus -- reset-password step's primary input
                  autoFocus
                />
              </Field>
              <Field>
                <AccountFormSubmit pending={loading} className="w-full" disabled={loading}>
                  {m.auth_reset_send_code()}
                </AccountFormSubmit>
              </Field>
            </FieldGroup>
          </AccountForm>
        ) : (
          <AccountForm onSubmit={(event) => void handleReset(event.currentTarget)}>
            <FieldGroup>
              <OtpCodeStep
                error={error}
                otp={otp}
                onOtpChange={setOtp}
                autoFocusOnMount
                submit={
                  <AccountFormSubmit
                    pending={loading}
                    className="w-full"
                    disabled={otp.length < OTP_LENGTH || loading}
                  >
                    {m.auth_reset_submit()}
                  </AccountFormSubmit>
                }
                actions={
                  <>
                    <Button
                      pending={resending}
                      type="button"
                      variant="link-muted"
                      disabled={resending}
                      onClick={() => void handleResend()}
                    >
                      {m.auth_reset_resend()}
                    </Button>
                    <p className="text-muted-foreground text-sm">{m.auth_reset_spam_hint()}</p>
                  </>
                }
              >
                <FormInputField
                  name="newPassword"
                  label={m.auth_reset_new_password_label()}
                  type="password"
                  autoComplete="new-password"
                  error={passwordErrors.newPassword}
                  onInput={() => setPasswordErrors({})}
                />
                <FormInputField
                  name="confirmPassword"
                  label={m.auth_reset_confirm_password_label()}
                  type="password"
                  autoComplete="new-password"
                  error={passwordErrors.confirmPassword}
                  onInput={() => setPasswordErrors({})}
                />
              </OtpCodeStep>
            </FieldGroup>
          </AccountForm>
        )}

        <p className="text-muted-foreground text-center text-sm">
          <TextLink
            variant="muted"
            render={
              <Link
                rel="nofollow"
                to="/login"
                search={{ redirect: undefined, email: email.trim() || undefined }}
                onClick={(event) => {
                  if (isPlainClick(event)) {
                    event.preventDefault();
                    const typed = emailForm.current ? formText(emailForm.current, "email") : email;
                    void navigate({
                      to: "/login",
                      search: { redirect: undefined, email: typed.trim() || undefined },
                    });
                  }
                }}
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
