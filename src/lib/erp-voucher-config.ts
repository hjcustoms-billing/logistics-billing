/** ERP 자동전표처리(일반) 업로드 설정 — 회사 ERP 계정과목에 맞게 수정하세요 */
export const ERP_VOUCHER_CONFIG = {
  /** 회계단위 (IN_DIV_CD) 4자 */
  inDivCd: "1000",
  /** 사업장 (M_DIV_CD) — 없으면 빈 문자열 */
  mDivCd: "",
  /** 차변: 물류비 (ACCT_CD) */
  acctExpense: "8380099",
  /** 차변: 부가세대급금 (ACCT_CD) */
  acctVat: "1350000",
  /** 대변: 지급 계정 (ACCT_CD) */
  acctBank: "2530000",
  /** 전표유형: 1=일반 2=매입 */
  docuTy: "2",
} as const;

export const ERP_VOUCHER_TEMPLATE_URL = "/templates/erp-voucher-template.xlsx";

/** 차대구분: 3=차변, 4=대변 */
export const ERP_DRCR = {
  debit: 3,
  credit: 4,
} as const;
