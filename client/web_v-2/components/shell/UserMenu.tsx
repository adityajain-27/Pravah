"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { Logout01Icon, UserIcon } from "@hugeicons/core-free-icons";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ProfileSheet } from "@/components/admin/ProfileSheet";
import { RoleBadge } from "./RoleBadge";
import { markIntentionalLogout } from "@/components/providers/AuthGate";
import { useAuthStore } from "@/store/authStore";
import { disconnectSocket } from "@/lib/socket";
import { useT } from "@/lib/i18n";

export function UserMenu() {
  const t = useT("shell");
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const [profileOpen, setProfileOpen] = useState(false);
  if (!user) return null;
  const initial = (user.name.trim()[0] ?? "?").toUpperCase();

  async function signOut() {
    markIntentionalLogout();
    disconnectSocket();
    await useAuthStore.getState().logout();
    router.push("/login");
  }

  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t("user.menu")}
        className="inline-flex min-h-10 items-center gap-2 rounded-control border border-transparent px-1.5 text-start outline-none hover:bg-sunken focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:min-h-11"
      >
        <span aria-hidden="true" className="inline-flex size-8 items-center justify-center rounded-control border border-line-strong bg-sunken font-display text-sm font-semibold text-ink">
          {initial}
        </span>
        <span className="hidden max-w-32 truncate text-sm font-medium text-ink xl:inline">{user.name}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuLabel>{t("user.signedInAs")}</DropdownMenuLabel>
        <div className="flex flex-col items-start gap-1.5 px-2 pb-2">
          <span className="break-words text-sm font-semibold text-ink">{user.name}</span>
          <RoleBadge role={user.role} />
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setProfileOpen(true)}>
          <HugeiconsIcon icon={UserIcon} size={16} aria-hidden="true" />
          {t("user.profile")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void signOut()}>
          <HugeiconsIcon icon={Logout01Icon} size={16} aria-hidden="true" />
          {t("user.signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <ProfileSheet open={profileOpen} onOpenChange={setProfileOpen} />
    </>
  );
}
