import { useState } from "react";
import { ko } from "react-day-picker/locale";
import { CalendarIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { maxSalesIssueDate } from "@/lib/sales-invoice";

function digitsOnly(value: string) {
  return value.replace(/\D/g, "");
}

function formatFromTyping(raw: string) {
  const digits = digitsOnly(raw).slice(0, 8);
  if (digits.length <= 4) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
}

export function ymdFromDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function dateFromYmd(value: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function maxSelectableDate() {
  return dateFromYmd(maxSalesIssueDate()) ?? new Date();
}

type SalesDatePickerProps = {
  value: string;
  onChange: (next: string) => void;
  onCommit?: (next: string) => void;
  disabled?: boolean;
  className?: string;
  inputClassName?: string;
  buttonClassName?: string;
  placeholder?: string;
};

export function SalesDatePicker({
  value,
  onChange,
  onCommit,
  disabled,
  className,
  inputClassName,
  buttonClassName,
  placeholder = "년-월-일",
}: SalesDatePickerProps) {
  const [open, setOpen] = useState(false);
  const selected = dateFromYmd(value);
  const maxDate = maxSelectableDate();

  function commitPicked(date: Date) {
    const next = ymdFromDate(date);
    onChange(next);
    onCommit?.(next);
    setOpen(false);
  }

  return (
    <div className={cn("flex items-center gap-1", className)}>
      <Input
        type="text"
        inputMode="numeric"
        placeholder={placeholder}
        className={inputClassName}
        value={value}
        disabled={disabled}
        title="당월 이후 달은 발행예정으로 넣습니다"
        onChange={(e) => onChange(formatFromTyping(e.target.value))}
        onBlur={() => onCommit?.(value)}
      />
      <Popover modal open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="icon"
            disabled={disabled}
            className={cn("shrink-0", buttonClassName)}
            aria-label="달력에서 날짜 선택"
          >
            <CalendarIcon className="size-4" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            locale={ko}
            selected={selected}
            defaultMonth={selected ?? maxDate}
            onSelect={(date) => {
              if (!date) return;
              commitPicked(date);
            }}
            disabled={{ after: maxDate }}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}
