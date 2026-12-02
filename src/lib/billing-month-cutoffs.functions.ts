import { callAppApi } from "@/lib/app-api";

type CutoffRow = {
  billing_month: string;
  cutoff_date: string | null;
  cutoff_at: string | null;
  is_closed: boolean;
};

export function getBillingMonthCutoffs() {
  return callAppApi<CutoffRow[]>("cutoffs");
}

export function listBillingMonthCutoffs() {
  return callAppApi<CutoffRow[]>("cutoffs-admin-list");
}

export function upsertBillingMonthCutoff({
  data,
}: {
  data: { billing_month: string; cutoff_date: string; is_closed: boolean };
}) {
  return callAppApi<{ ok: true; row: CutoffRow }>("cutoffs-upsert", data);
}

export function deleteBillingMonthCutoff({ data }: { data: { billing_month: string } }) {
  return callAppApi<{ ok: true }>("cutoffs-delete", data);
}
