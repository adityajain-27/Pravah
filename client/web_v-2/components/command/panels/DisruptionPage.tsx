"use client";

import Link from "next/link";
import { PageHeader } from "@/components/shell/PageHeader";
import { useT } from "@/lib/i18n";
import { DisruptionDetailView } from "./DisruptionDetailView";

/** Client body of /disruptions/[id]; kept here so app/ stays a thin server page. */
export function DisruptionPage({ id }: { id: string }) {
  const t = useT("command");
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 pb-10">
      <PageHeader
        title={t("page.title")}
        description={t("page.description")}
        actions={
          <Link
            href="/command-center"
            className="inline-flex min-h-8 items-center text-sm font-medium text-ink underline decoration-brand decoration-2 underline-offset-4 outline-none hover:decoration-gold focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:min-h-11"
          >
            {t("page.back")}
          </Link>
        }
      />
      <div className="px-4 sm:px-6">
        <DisruptionDetailView id={id} />
      </div>
    </div>
  );
}
