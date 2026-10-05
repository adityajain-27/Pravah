"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { CheckmarkCircle02Icon, Clock01Icon, Cancel01Icon, HelpCircleIcon } from "@hugeicons/core-free-icons";
import { Badge } from "@/components/ui/badge";
import { SeverityBadge, type AlertSeverity } from "@/components/ui/badge";
import { useT } from "@/lib/i18n";
import type { FieldReportStatus, Severity } from "@/lib/types/api";

const SEV: Record<Severity, AlertSeverity> = { unknown: "info", low: "info", medium: "warning", high: "critical", critical: "emergency" };

export function ReportSeverity({ severity }: { severity: Severity }) {
  const t = useT("reports");
  return <SeverityBadge severity={SEV[severity] ?? "info"} label={t(`severity.${severity}`)} />;
}

export function ReportStatusBadge({ status }: { status: FieldReportStatus | null | undefined }) {
  const t = useT("reports");
  if (!status) {
    return <Badge variant="outline" icon={<HugeiconsIcon icon={HelpCircleIcon} size={12} />}>{t("status.unknown")}</Badge>;
  }
  const icon = status === "confirmed" ? CheckmarkCircle02Icon : status === "rejected" ? Cancel01Icon : Clock01Icon;
  const variant = status === "confirmed" ? "success" : status === "rejected" ? "danger" : "neutral";
  return <Badge variant={variant} icon={<HugeiconsIcon icon={icon} size={12} />}>{t(`status.${status}`)}</Badge>;
}
