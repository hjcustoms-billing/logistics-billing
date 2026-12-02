import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/auth")({
  head: () => ({ meta: [{ title: "로그인 · 물류비용청구서" }] }),
  beforeLoad: () => {
    throw redirect({ to: "/login" });
  },
  component: () => null,
});
