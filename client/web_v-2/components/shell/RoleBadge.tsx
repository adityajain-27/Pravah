"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import {
  ShieldUserIcon, Building03Icon, Location01Icon, ToolsIcon, ShippingTruck01Icon, Car01Icon, UserIcon,
} from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";
import { Badge } from "@/components/ui/badge";
import { useT } from "@/lib/i18n";
import type { Role } from "@/lib/roles";

// Each role gets its own glyph so the role is never conveyed by colour or text alone.
const ROLE_ICON: Record<Role, IconSvgElement> = {
  admin: ShieldUserIcon,
  state_officer: Building03Icon,
  district_officer: Location01Icon,
  pwd_engineer: ToolsIcon,
  logistician: ShippingTruck01Icon,
  driver: Car01Icon,
  citizen: UserIcon,
};

export function RoleBadge({ role, className }: { role: Role; className?: string }) {
  const tc = useT("common");
  return (
    <Badge variant="outline" className={className} icon={<HugeiconsIcon icon={ROLE_ICON[role]} size={12} />}>
      {tc(`roles.${role}`)}
    </Badge>
  );
}
