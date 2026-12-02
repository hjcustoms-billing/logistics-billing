import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/billings/compose")({
  beforeLoad: () => {
    throw redirect({ to: "/billing-compose" });
  },
});
