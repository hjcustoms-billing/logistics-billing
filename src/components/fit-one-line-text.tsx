import { cn } from "@/lib/utils";
import { useCallback, useLayoutEffect, useRef } from "react";

/** 칸 너비에 맞춰 글자 크기를 줄여 한 줄로 보이게 한다. */
export function FitOneLineText({
  text,
  className,
  minPx = 9,
}: {
  text: string;
  className?: string;
  minPx?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  const fit = useCallback(() => {
    const el = ref.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    el.style.fontSize = "";
    const max = parseFloat(getComputedStyle(el).fontSize) || 13;
    let reserved = 0;
    for (const child of Array.from(parent.children)) {
      if (child !== el) reserved += (child as HTMLElement).offsetWidth;
    }
    const gap = parseFloat(getComputedStyle(parent).gap || "0") || 0;
    const extraGaps = Math.max(0, parent.children.length - 1) * gap;
    const available = parent.clientWidth - reserved - extraGaps;
    if (available <= 0) return;
    el.style.maxWidth = `${available}px`;
    el.style.whiteSpace = "nowrap";
    let size = max;
    while (size > minPx && el.scrollWidth > el.clientWidth + 0.5) {
      size -= 0.5;
      el.style.fontSize = `${size}px`;
    }
  }, [minPx, text]);

  useLayoutEffect(() => {
    fit();
    const el = ref.current;
    const parent = el?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    if (parent) ro.observe(parent);
    return () => ro.disconnect();
  }, [fit]);

  return (
    <span
      ref={ref}
      className={cn(
        "min-w-0 overflow-hidden whitespace-nowrap print:whitespace-normal print:overflow-visible",
        className,
      )}
      title={text}
    >
      {text}
    </span>
  );
}
