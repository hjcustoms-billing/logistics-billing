import { LOGIN_EMAIL_DOMAIN, emailLocalPart } from "@/lib/login-email";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type FixedDomainEmailInputProps = {
  id?: string;
  name?: string;
  value: string;
  onChange: (localPart: string) => void;
  placeholder?: string;
  required?: boolean;
  autoComplete?: string;
  className?: string;
};

export function FixedDomainEmailInput({
  id,
  name,
  value,
  onChange,
  placeholder = "",
  required,
  autoComplete = "username",
  className,
}: FixedDomainEmailInputProps) {
  return (
    <div
      className={cn(
        "flex overflow-hidden rounded-md border border-input bg-background shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50",
        className,
      )}
    >
      <Input
        id={id}
        name={name}
        type="text"
        inputMode="email"
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(emailLocalPart(e.target.value))}
        required={required}
        placeholder={placeholder}
        className="min-w-0 flex-1 rounded-none border-0 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
      />
      <span className="flex shrink-0 items-center border-l border-input bg-muted/50 px-3 text-sm text-muted-foreground">
        @{LOGIN_EMAIL_DOMAIN}
      </span>
    </div>
  );
}
