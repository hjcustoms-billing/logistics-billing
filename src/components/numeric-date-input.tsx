import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  formatYmDigits,
  formatYmdDigits,
  isoYmToDigits,
  isoYmdToDigits,
  ymDigitsToIso,
  ymdDigitsToIso,
  digitsOnly,
} from "@/lib/numeric-date-input";
import { useEffect, useState } from "react";

type BaseProps = {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
};

export function NumericBillingMonthInput({ value, onChange, disabled, className }: BaseProps) {
  const [digits, setDigits] = useState(() => isoYmToDigits(value));

  useEffect(() => {
    setDigits(isoYmToDigits(value));
  }, [value]);

  return (
    <Input
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      placeholder="YYYYMM"
      disabled={disabled}
      value={formatYmDigits(digits)}
      onChange={(e) => {
        const next = digitsOnly(e.target.value).slice(0, 6);
        setDigits(next);
        if (next.length === 0) {
          onChange("");
          return;
        }
        if (next.length === 6) {
          const iso = ymDigitsToIso(next);
          if (iso) onChange(iso);
        }
      }}
      className={cn("tabular-nums tracking-wide", className)}
    />
  );
}

export function NumericYmdInput({ value, onChange, disabled, className }: BaseProps) {
  const [digits, setDigits] = useState(() => isoYmdToDigits(value));

  useEffect(() => {
    setDigits(isoYmdToDigits(value));
  }, [value]);

  return (
    <Input
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      placeholder="YYYYMMDD"
      disabled={disabled}
      value={formatYmdDigits(digits)}
      onChange={(e) => {
        const next = digitsOnly(e.target.value).slice(0, 8);
        setDigits(next);
        if (next.length === 0) {
          onChange("");
          return;
        }
        if (next.length === 8) {
          const iso = ymdDigitsToIso(next);
          if (iso) onChange(iso);
        }
      }}
      className={cn("tabular-nums tracking-wide", className)}
    />
  );
}
