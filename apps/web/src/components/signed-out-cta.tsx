import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useEffect } from "react";

import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TextLink } from "@/components/ui/text-link";
import { useHydrated } from "@/hooks/use-hydrated";
import { useUserId } from "@/hooks/use-session";
import { useSignInSearch } from "@/hooks/use-sign-in-search";
import { trackSignupCta, trackSignupPromptView } from "@/lib/analytics";
import { cn } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

export function SignInLink({
  children,
  variant = "muted",
}: {
  children?: ReactNode;
  variant?: "muted" | "default";
}) {
  const signIn = useSignInSearch();
  return (
    <TextLink
      variant={variant}
      className="font-medium"
      render={<Link rel="nofollow" {...signIn} />}
    >
      {children}
    </TextLink>
  );
}

/**
 * Sign-in / create-account pair that sends the visitor back to the page they
 * came from, so a token in the URL survives the trip through login.
 */
export function SignedOutAuthButtons({
  source,
  redirect,
  signInLabel,
  signUpLabel,
  onNavigate,
  className,
}: {
  source: string;
  redirect?: string;
  signInLabel?: string;
  signUpLabel?: string;
  onNavigate?: () => void;
  className?: string;
}) {
  const signIn = useSignInSearch();
  const search = redirect === undefined ? signIn.search : { redirect, email: undefined };
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <Link
        rel="nofollow"
        to="/login"
        search={search}
        className={buttonVariants({ variant: "ghost" })}
        onClick={() => onNavigate?.()}
      >
        {signInLabel ?? m.common_sign_in()}
      </Link>
      <Link
        rel="nofollow"
        to="/signup"
        search={search}
        className={buttonVariants()}
        onClick={() => {
          onNavigate?.();
          trackSignupCta(source);
        }}
      >
        {signUpLabel ?? m.auth_create_account()}
      </Link>
    </div>
  );
}

/**
 * Gated on hydration because these pages are SSR'd behind a shared public
 * cache, so anything per-viewer has to be resolved on the client.
 */
export function PublicShareCta({
  source,
  title,
  children,
}: {
  source: string;
  title: string;
  children: ReactNode;
}) {
  const hydrated = useHydrated();
  const userId = useUserId();
  const visible = hydrated && !userId;
  useEffect(() => {
    if (visible) {
      trackSignupPromptView(source);
    }
  }, [visible, source]);
  if (!visible) {
    return null;
  }
  return (
    <Card className="my-3 flex-row flex-wrap items-center justify-between gap-3 px-4">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="font-medium">{title}</span>
        <span className="text-muted-foreground">{children}</span>
      </div>
      <SignedOutAuthButtons source={source} signUpLabel={m.auth_create_free_account()} />
    </Card>
  );
}
