/** 배포 하위 경로(예: /logistics-billing/)를 붙인 주소. window.location 이동에 쓴다. */
export function appPath(path: string) {
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

/** 현재 주소에서 배포 하위 경로를 뺀 앱 내부 경로 */
export function appPathname() {
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  const { pathname } = window.location;
  return base && pathname.startsWith(base) ? pathname.slice(base.length) || "/" : pathname;
}
