import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/_authenticated/contribute_/image")({
  beforeLoad: () => {
    throw redirect({ to: "/contribute", replace: true, statusCode: 301 });
  },
});
