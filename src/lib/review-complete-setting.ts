const KEY = "hj-auto-download-on-review-complete";

/** 이 브라우저(이 컴퓨터)에서 검토 완료 시 청구서·매입계산서를 받을지 */
export function isReviewCompleteAutoDownloadEnabled() {
  try {
    if (typeof localStorage === "undefined") return false;
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function setReviewCompleteAutoDownloadEnabled(enabled: boolean) {
  try {
    if (typeof localStorage === "undefined") return;
    if (enabled) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    // 저장 실패해도 이번 세션 동작은 호출 쪽에서 유지
  }
}
