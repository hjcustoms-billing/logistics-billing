import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/billings/new")({
  beforeLoad: () => {
    throw redirect({ to: "/billing-compose" });
  },
});
