import type { ReactNode } from "react";

import { Field, FieldError } from "@/components/ui/field";
import { SixDigitOtpInput } from "@/features/account/components/six-digit-otp-input";

export function OtpCodeStep({
  error,
  otp,
  onOtpChange,
  onComplete,
  autoFocusOnMount,
  submit,
  actions,
  children,
}: {
  error?: string | null;
  otp: string;
  onOtpChange: (value: string) => void;
  onComplete?: (value: string) => void;
  autoFocusOnMount?: boolean;
  submit: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <>
      {error ? <FieldError>{error}</FieldError> : null}
      <Field className="items-center">
        <div className="flex justify-center">
          <SixDigitOtpInput
            autoFocusOnMount={autoFocusOnMount}
            value={otp}
            onChange={onOtpChange}
            onComplete={onComplete}
          />
        </div>
      </Field>
      {children}
      <Field>
        {submit}
        {actions}
      </Field>
    </>
  );
}
