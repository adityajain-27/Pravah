"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowUp01Icon, ArrowDown01Icon, UnfoldMoreIcon } from "@hugeicons/core-free-icons";
import { TableHead } from "@/components/ui/table";

export type SortDir = "asc" | "desc";

export function SortHead<K extends string>({
  col, label, sort, onSort, numeric,
}: {
  col: K;
  label: string;
  sort: { key: K; dir: SortDir };
  onSort: (k: K) => void;
  numeric?: boolean;
}) {
  const active = sort.key === col;
  return (
    <TableHead numeric={numeric} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button
        type="button"
        onClick={() => onSort(col)}
        className="inline-flex min-h-8 items-center gap-1 rounded-control font-semibold hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:min-h-11"
      >
        {label}
        <HugeiconsIcon
          icon={active ? (sort.dir === "asc" ? ArrowUp01Icon : ArrowDown01Icon) : UnfoldMoreIcon}
          size={12}
          aria-hidden="true"
        />
      </button>
    </TableHead>
  );
}

export function toggleSort<K extends string>(prev: { key: K; dir: SortDir }, key: K, firstDir: SortDir = "asc") {
  return prev.key === key ? { key, dir: (prev.dir === "asc" ? "desc" : "asc") as SortDir } : { key, dir: firstDir };
}
