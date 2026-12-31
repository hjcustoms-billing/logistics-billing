import { appPath } from "@/lib/app-path";

/** ERP 자동전표처리(일반) — 출금(지급자료) 전표 */
export const ERP_VOUCHER_CONFIG = {
  /** 회계단위 (IN_DIV_CD) 4자 */
  inDivCd: "1000",
  /** 대변: 보통예금(우리은행) */
  acctBank: "1030000",
  /** 차변: 미지급금 */
  acctPayable: "2530000",
  /** 출금 은행 거래처코드 (TR_CD) */
  bankVendorCode: "03842",
  /** 출금 은행 거래처명 (TR_NM) */
  bankVendorName: "우리은행",
  /** 전표유형: 1=일반 */
  docuTy: "1",
} as const;

export const ERP_VOUCHER_TEMPLATE_PATH = "/templates/erp-voucher-template.xlsx";

export function erpVoucherTemplateUrl() {
  return appPath(ERP_VOUCHER_TEMPLATE_PATH);
}

/** 차대구분: 3=차변, 4=대변 */
export const ERP_DRCR = {
  debit: 3,
  credit: 4,
} as const;

/** 자동전표처리(일반) 양식 머리글 3행 */
export const ERP_VOUCHER_HEADER_ROWS: (string | number)[][] = [
  [
    "작성일자",
    "회계단위",
    "작성번호",
    "라인순번",
    "계정과목",
    "차대구분",
    "적요",
    "계정금액",
    "거래처",
    "품의내역",
    "전표유형",
    "프로젝트",
    "증빙코드",
    "사용부서",
    "거래처명",
  ],
  [
    "MENU_DT",
    "IN_DIV_CD",
    "MENU_SQ",
    "MENU_LN_SQ",
    "ACCT_CD",
    "DRCR_FG",
    "RMK_DC",
    "ACCT_AM",
    "TR_CD",
    "ISU_DOC",
    "DOCU_TY",
    "PJT_CD",
    "ATTR_CD",
    "CT_DEPT",
    "TR_NM",
  ],
  [
    "타입 : 문자\n길이 : 8\n필수 : True\n설명 : 작성일자를 입력합니다.",
    "타입 : 문자\n길이 : 4\n필수 : True\n설명 : 전표의 회계단위를 입력합니다.",
    "타입 : 숫자\n길이 : 5,0\n필수 : True\n설명 : 작성일자별 작성번호를 입력합니다.",
    "타입 : 숫자\n길이 : 5,0\n필수 : True\n설명 : 작성일자,작성번호별 라인순번을 입력합니다.",
    "타입 : 숫자\n길이 : 7\n필수 : True\n설명 : 계정과목 코드를 입력합니다.",
    "타입 : 숫자\n길이 : 1\n필수 : True\n설명 : 3.차변 4.대변",
    "타입 : 문자\n길이 : 80\n필수 : False\n설명 : 적요내역을 입력합니다.",
    "타입 : 숫자\n길이 : 17,4\n필수 : True\n설명 : 계정금액을 입력합니다.",
    "타입 : 문자\n길이 : 10\n필수 : False\n설명 : 거래처코드를 입력합니다.",
    "타입 : 문자\n길이 : 100\n필수 : False\n설명 : 전표의 품의내역을 입력합니다.",
    "타입 : 문자\n길이 : 1\n필수 : False\n설명 : 1.일반 2.매입 3.매출 4.수금 5.반제 6.수정 7.본지점 8.결산 9.결의서",
    "타입 : 문자\n길이 : 10\n필수 : False\n설명 : 프로젝트를 입력합니다.(D1)",
    "타입 : 문자\n길이 : 4\n필수 : False\n설명 : 증빙코드를 입력합니다.",
    "타입 : 문자\n길이 : 10\n필수 : False\n설명 : 사용부서를 입력합니다.(C1)",
    "타입 : 문자\n길이 : 60\n필수 : False\n설명 : 거래처명칭을 입력합니다.",
  ],
];
