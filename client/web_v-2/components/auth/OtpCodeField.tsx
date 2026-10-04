"use client";

import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n";

export function OtpCodeField({
  value, onChange, error, autoFocus,
}: { value: string; onChange: (v: string) => void; error?: string; autoFocus?: boolean }) {
  const t = useT("auth");
  return (
    <Field label={t("otp.codeLabel")} hint={t("otp.codeHint")} error={error} required>
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={6}
        size="lg"
        className="text-center font-mono text-xl tracking-[0.5em]"
        data-autofocus={autoFocus ? "" : undefined}
      />
    </Field>
  );
}
