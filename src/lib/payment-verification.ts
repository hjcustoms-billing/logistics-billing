import { lookupBankCode, payeeBankNameForTransfer } from "@/lib/bank-queries";
import { isStandardVatRate } from "@/lib/domain";
import {
  isBillingItemPaymentReady,
  teamNameFromBilling,
  type BillingDetail,
  type BillingItemRow,
} from "@/lib/billing-queries";
import { compareTeamName } from "@/lib/team-order";
import type { PaymentTransferRow } from "@/lib/payment-transfer-excel";

export type PaymentIssue = { level: "error" | "warn"; message: string };

export type PaymentLine = {
  billingId: string;
  itemId: string;
  billingMonth: string;
  managerName: string;
  teamName: string;
  shipperName: string;
  supplierName: string;
  status: string;
  supply: number;
  vat: number;
  amount: number;
  payeeLabel: string;
  filePath: string | null;
  salesConfirmReady: boolean;
  issues: PaymentIssue[];
  transfer: PaymentTransferRow | null;
};

/** 청구서 + 지급처(계좌)별 합계 */
export type PayeePaymentSummary = {
  key: string;
  billingId: string;
  billingMonth: string;
  managerName: string;
  teamName: string;
  shipperName: string;
  payeeName: string;
  bankName: string;
  bankCode: string | null;
  accountNumber: string;
  accountHolder: string;
  paymentType: string | null;
  amount: number;
  creditAmount: number;
  itemCount: number;
  transfer: PaymentTransferRow;
};

function normalizeAccount(value: string) {
  return value.replace(/[\s-]/g, "");
}

function payeeLabel(item: BillingItemRow) {
  if (!item.payee) return "";
  const bankName = payeeBankNameForTransfer(item.payment_type, item.payee.bank_name);
  return `${item.payee.payee_name} / ${bankName} ${item.payee.account_number}`;
}

export function buildPaymentLines(
  details: BillingDetail[],
  banks: { name: string; code: string | null }[],
  options?: { onlySalesConfirmed?: boolean },
): PaymentLine[] {
  const onlySalesConfirmed = options?.onlySalesConfirmed ?? false;
  const lines: PaymentLine[] = [];

  for (const billing of details) {
    const team = teamNameFromBilling(billing);
    for (const item of billing.items) {
      const salesConfirmReady = isBillingItemPaymentReady(item);
      if (onlySalesConfirmed && !salesConfirmReady) continue;

      const supply = Number(item.supply_amount || 0);
      const vat = Number(item.vat_amount || 0);
      const amount = Number(item.total_amount || 0);
      const issues: PaymentIssue[] = [];
      const payee = item.payee;

      if (!salesConfirmReady) {
        issues.push({ level: "warn", message: "청구확인에서 청구 완료되지 않았습니다" });
      }
      if (!payee) issues.push({ level: "error", message: "입금 계좌가 없습니다" });
      else {
        const bankName = payeeBankNameForTransfer(item.payment_type, payee.bank_name);
        if (!bankName) issues.push({ level: "error", message: "입금 은행이 없습니다" });
        if (!normalizeAccount(payee.account_number ?? "")) issues.push({ level: "error", message: "계좌번호가 없습니다" });
        if (!payee.account_holder?.trim()) issues.push({ level: "error", message: "예금주가 없습니다" });
        const code = lookupBankCode(bankName, banks);
        if (bankName && !code) {
          issues.push({ level: "warn", message: "은행코드를 찾지 못했습니다" });
        }
      }
      if (amount === 0) issues.push({ level: "warn", message: "지급 금액이 0원입니다" });
      if (Math.abs(supply + vat - amount) > 1) {
        issues.push({ level: "error", message: "공급가액과 세액의 합이 합계와 다릅니다" });
      }
      if (!isStandardVatRate(supply, vat)) {
        issues.push({ level: "warn", message: "부가세가 공급가액의 10%가 아닙니다" });
      }

      const supplierName = item.supplier?.name ?? item.invoice?.supplier_name ?? "-";
      lines.push({
        billingId: billing.id,
        itemId: item.id,
        billingMonth: billing.billing_month,
        managerName: billing.manager_name?.trim() || "담당자 미지정",
        teamName: team,
        shipperName: billing.shipper?.name ?? "-",
        supplierName,
        status: billing.status,
        supply,
        vat,
        amount,
        payeeLabel: payeeLabel(item),
        filePath: item.invoice?.source_file_url ?? null,
        salesConfirmReady,
        issues,
        transfer: payee
          ? {
              billing_month: billing.billing_month,
              manager_name: billing.manager_name,
              team_name: team || null,
              supplier_name: supplierName,
              shipper_name: billing.shipper?.name ?? null,
              payment_type: item.payment_type,
              payee_name: payee.payee_name,
              bank_name: payeeBankNameForTransfer(item.payment_type, payee.bank_name),
              bank_code: lookupBankCode(payeeBankNameForTransfer(item.payment_type, payee.bank_name), banks) || null,
              account_number: payee.account_number,
              account_holder: payee.account_holder,
              amount,
              credit_amount: amount < 0 ? amount : 0,
              memo: item.description,
            }
          : null,
      });
    }
  }

  const seen = new Map<string, number>();
  for (const line of lines) {
    if (!line.transfer) continue;
    const key = `${line.billingMonth}|${normalizeAccount(line.transfer.account_number)}|${line.amount}`;
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  for (const line of lines) {
    if (!line.transfer) continue;
    const key = `${line.billingMonth}|${normalizeAccount(line.transfer.account_number)}|${line.amount}`;
    if ((seen.get(key) ?? 0) > 1) {
      line.issues.push({ level: "warn", message: "같은 대상 월에 동일 계좌·금액이 중복됩니다" });
    }
  }

  return lines.sort((a, b) => compareTeamName(a.teamName, b.teamName));
}

export function lineHasError(line: PaymentLine) {
  return line.issues.some((issue) => issue.level === "error");
}

/** 청구서별·지급처(계좌)별로 지급 금액을 합산한다. */
export function summarizePaymentsByBillingPayee(lines: PaymentLine[]): PayeePaymentSummary[] {
  const map = new Map<string, PayeePaymentSummary>();

  for (const line of lines) {
    if (lineHasError(line) || !line.transfer) continue;
    const account = normalizeAccount(line.transfer.account_number);
    const key = `${line.billingId}|${account}|${line.transfer.bank_name}`;
    const existing = map.get(key);
    if (existing) {
      existing.amount += line.amount;
      if (line.amount < 0) existing.creditAmount += line.amount;
      existing.itemCount += 1;
      existing.transfer = {
        ...existing.transfer,
        amount: existing.amount,
        credit_amount: existing.creditAmount,
      };
      continue;
    }
    map.set(key, {
      key,
      billingId: line.billingId,
      billingMonth: line.billingMonth,
      managerName: line.managerName,
      teamName: line.teamName,
      shipperName: line.shipperName,
      payeeName: line.transfer.payee_name,
      bankName: line.transfer.bank_name,
      bankCode: line.transfer.bank_code,
      accountNumber: line.transfer.account_number,
      accountHolder: line.transfer.account_holder,
      paymentType: line.transfer.payment_type,
      amount: line.amount,
      creditAmount: line.amount < 0 ? line.amount : 0,
      itemCount: 1,
      transfer: {
        ...line.transfer,
        amount: line.amount,
        credit_amount: line.amount < 0 ? line.amount : 0,
      },
    });
  }

  return [...map.values()]
    .filter((row) => row.amount > 0)
    .sort(
      (a, b) =>
        a.billingMonth.localeCompare(b.billingMonth) ||
        compareTeamName(a.teamName, b.teamName) ||
        a.shipperName.localeCompare(b.shipperName, "ko") ||
        a.payeeName.localeCompare(b.payeeName, "ko"),
    );
}
