import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/_authenticated/contribute_/fix")({
  beforeLoad: () => {
    throw redirect({ to: "/contribute", replace: true, statusCode: 301 });
  },
});
