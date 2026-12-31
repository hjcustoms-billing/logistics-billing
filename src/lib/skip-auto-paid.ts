const SKIP_AUTO_PAID_KEY = "hj-skip-auto-paid-billing-ids";

export function readSkipAutoPaidIds() {
  try {
    const raw = localStorage.getItem(SKIP_AUTO_PAID_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((id: unknown) => typeof id === "string") : []);
  } catch {
    return new Set<string>();
  }
}

export function addSkipAutoPaidId(id: string) {
  const next = readSkipAutoPaidIds();
  next.add(id);
  localStorage.setItem(SKIP_AUTO_PAID_KEY, JSON.stringify([...next]));
}

export function removeSkipAutoPaidId(id: string) {
  const next = readSkipAutoPaidIds();
  next.delete(id);
  localStorage.setItem(SKIP_AUTO_PAID_KEY, JSON.stringify([...next]));
}
