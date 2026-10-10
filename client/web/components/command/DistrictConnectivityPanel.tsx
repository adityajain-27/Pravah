"use client";

// GET /situational-awareness/accessibility — Live district-level connectivity &
// accessibility scoring across all North-Eastern districts.
//
// Powered by the PostgreSQL `districts` table and precomputed graph routing passes
// from Guwahati to each district HQ. Shows isolation risk, transit duration,
// and linked supply deficit alerts in real time.

import { useEffect, useState, useMemo } from "react";
import { fetchAccessibility } from "@/lib/api/network";
import type { AccessibilityBand, DistrictAccessibility } from "@/lib/types/api";
import { pct, titleize } from "@/lib/format";
import { IconMapPin, IconTriangleAlert, IconWifiOff, IconCheck, IconLoader2 } from "@/components/marketing/icons";

const BAND_BADGE: Record<AccessibilityBand, { label: string; chip: string }> = {
  good: { label: "Good", chip: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  degraded: { label: "Degraded", chip: "bg-amber-50 text-amber-700 ring-amber-200" },
  poor: { label: "Poor", chip: "bg-orange-50 text-orange-700 ring-orange-200" },
  isolated: { label: "Isolated", chip: "bg-red-50 text-red-700 ring-red-200" },
};
const PAGE_SIZE = 10;

function formatDuration(seconds: number | null): string {
  if (seconds == null) return "—";
  const hours = seconds / 3600;
  if (hours < 1) return `${Math.round(seconds / 60)} min`;
  return `${hours.toFixed(1)} hrs`;
}

export function DistrictConnectivityPanel() {
  const [districts, setDistricts] = useState<DistrictAccessibility[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState("");
  const [selectedBand, setSelectedBand] = useState<AccessibilityBand | "all">("all");
  const [cutOffOnly, setCutOffOnly] = useState(false);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAccessibility({ limit: 125 });
      setDistricts(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load district connectivity");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Reset to page 1 whenever search or filter options change
  useEffect(() => {
    setCurrentPage(1);
  }, [search, selectedBand, cutOffOnly]);

  const filtered = useMemo(() => {
    return districts.filter((d) => {
      if (search) {
        const q = search.toLowerCase();
        const matchesName = d.name.toLowerCase().includes(q);
        const matchesState = d.state_name?.toLowerCase().includes(q) ?? false;
        if (!matchesName && !matchesState) return false;
      }
      if (selectedBand !== "all" && d.band !== selectedBand) {
        return false;
      }
      if (cutOffOnly && !d.is_cut_off) {
        return false;
      }
      return true;
    });
  }, [districts, search, selectedBand, cutOffOnly]);

  const totalDistricts = districts.length;
  const cutOffCount = districts.filter((d) => d.is_cut_off).length;

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const validCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (validCurrentPage - 1) * PAGE_SIZE;
  const paginatedRows = useMemo(() => {
    return filtered.slice(startIndex, startIndex + PAGE_SIZE);
  }, [filtered, startIndex]);

  // Generate page numbers array (1 .. totalPages)
  const pageNumbers = useMemo(() => {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }, [totalPages]);

  return (
    <div className="glass-panel-light flex w-full flex-col overflow-hidden rounded-2xl shadow-sm">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-50 text-teal-600">
            <IconMapPin className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-[13px] font-semibold text-neutral-900">
              District Connectivity &amp; Accessibility
            </h2>
            <p className="text-[10.5px] text-neutral-400">
              Real-time passability from Guwahati to 125 regional district headquarters
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {cutOffCount > 0 && (
            <span className="flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700 ring-1 ring-inset ring-red-100">
              <IconTriangleAlert className="h-3 w-3" />
              {cutOffCount} cut off
            </span>
          )}
          <button
            onClick={loadData}
            disabled={loading}
            className="flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2 py-1 text-[11px] font-medium text-neutral-600 hover:bg-neutral-50 disabled:opacity-50"
            title="Refresh district accessibility data"
          >
            {loading ? <IconLoader2 className="h-3 w-3 animate-spin" /> : "Refresh"}
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-neutral-100 bg-neutral-50/50 px-4 py-2">
        <input
          type="text"
          placeholder="Search district..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-7 w-44 rounded-md border border-neutral-200 bg-white px-2 text-[11px] text-neutral-800 placeholder-neutral-400 focus:border-teal-500 focus:outline-none"
        />

        <div className="flex items-center gap-1">
          {(["all", "isolated", "poor", "degraded", "good"] as const).map((b) => (
            <button
              key={b}
              onClick={() => setSelectedBand(b)}
              className={`rounded-full px-2 py-0.5 text-[10px] font-medium transition-colors ${
                selectedBand === b
                  ? "bg-neutral-900 text-white"
                  : "bg-white text-neutral-600 ring-1 ring-inset ring-neutral-200 hover:bg-neutral-100"
              }`}
            >
              {b === "all" ? "All Bands" : titleize(b)}
            </button>
          ))}
        </div>

        <button
          onClick={() => setCutOffOnly((v) => !v)}
          className={`ml-auto rounded-full px-2.5 py-0.5 text-[10.5px] font-medium transition-colors ${
            cutOffOnly
              ? "bg-red-50 text-red-700 ring-1 ring-inset ring-red-200"
              : "text-neutral-500 hover:text-neutral-800"
          }`}
        >
          Cut off only ({cutOffCount})
        </button>
      </div>

      {/* Table Content */}
      <div className="scrollbar-thin w-full overflow-x-auto">
        {loading && districts.length === 0 && (
          <div className="flex flex-col gap-2 p-4">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded-lg bg-neutral-100" />
            ))}
          </div>
        )}

        {error && (
          <div className="px-4 py-8 text-center">
            <p className="text-[12px] text-red-600">{error}</p>
            <button
              onClick={loadData}
              className="mt-2 text-[11px] font-semibold text-teal-600 underline"
            >
              Retry
            </button>
          </div>
        )}

        {!loading && !error && filtered.length === 0 && (
          <p className="px-4 py-10 text-center text-[12px] text-neutral-400">
            No districts match the selected filters.
          </p>
        )}

        {!error && filtered.length > 0 && (
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 bg-white/95 backdrop-blur z-10">
              <tr className="border-b border-neutral-100 text-[10px] font-semibold uppercase tracking-wide text-neutral-400">
                <th className="w-10 px-3 py-2 text-center font-semibold">S.no.</th>
                <th className="px-4 py-2 font-semibold">District</th>
                <th className="px-2 py-2 text-right font-semibold">Guwahati Transit</th>
                <th className="px-2 py-2 text-right font-semibold">External Score</th>
                <th className="px-2 py-2 text-right font-semibold">Internal Score</th>
                <th className="px-2 py-2 text-right font-semibold">Index</th>
                <th className="px-3 py-2 font-semibold">Status / Band</th>
                <th className="px-4 py-2 font-semibold">Active Deficits</th>
              </tr>
            </thead>
            <tbody>
              {paginatedRows.map((d, idx) => {
                const bandInfo = d.band ? BAND_BADGE[d.band] : null;
                const isCut = d.is_cut_off === true;
                const rowNumber = startIndex + idx + 1;

                return (
                  <tr
                    key={d.district_id}
                    className={`border-b border-neutral-100 align-middle transition-colors hover:bg-neutral-50/70 ${
                      isCut ? "bg-red-50/20" : ""
                    }`}
                  >
                    {/* Row Index */}
                    <td className="px-3 py-2.5 text-center font-mono text-[11px] text-neutral-400">
                      {rowNumber}
                    </td>

                    {/* District & State */}
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[12px] font-semibold text-neutral-900">
                          {d.name.replace(/[\r\n>]/g, " ").trim()}
                        </span>
                        {isCut && (
                          <span
                            title="District is cut off (Connectivity below 0.20 threshold)"
                            className="inline-flex items-center text-red-600"
                          >
                            <IconWifiOff className="h-3 w-3" />
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-neutral-400">
                        {d.state_name ?? `ID #${d.district_id}`}
                      </div>
                    </td>

                    {/* Baseline Transit Time */}
                    <td className="px-2 py-2.5 text-right font-mono text-[11px] tabular-nums text-neutral-700">
                      {formatDuration(d.baseline_duration_s)}
                    </td>

                    {/* External Connectivity */}
                    <td className="px-2 py-2.5 text-right font-mono text-[11px] tabular-nums">
                      {d.connectivity != null ? (
                        <span
                          className={
                            d.connectivity < 0.2
                              ? "font-bold text-red-600"
                              : d.connectivity < 0.5
                                ? "text-amber-600"
                                : "text-neutral-800"
                          }
                        >
                          {pct(d.connectivity, 0)}
                        </span>
                      ) : (
                        <span className="text-neutral-300">Pending</span>
                      )}
                    </td>

                    {/* Internal Connectivity */}
                    <td className="px-2 py-2.5 text-right font-mono text-[11px] tabular-nums text-neutral-600">
                      {d.internal_connectivity != null ? pct(d.internal_connectivity, 0) : "—"}
                    </td>

                    {/* Composite Accessibility Index */}
                    <td className="px-2 py-2.5 text-right font-mono text-[11px] font-semibold tabular-nums text-neutral-800">
                      {d.accessibility_index != null ? d.accessibility_index.toFixed(2) : "—"}
                    </td>

                    {/* Status Badge */}
                    <td className="px-3 py-2.5">
                      {bandInfo ? (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide ring-1 ring-inset ${bandInfo.chip}`}
                        >
                          {bandInfo.label}
                        </span>
                      ) : (
                        <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[9.5px] font-medium text-neutral-500">
                          {isCut ? "Cut Off" : "Monitoring"}
                        </span>
                      )}
                    </td>

                    {/* Commodity Supply Gaps */}
                    <td className="px-4 py-2.5">
                      {d.supply_gaps && d.supply_gaps.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {d.supply_gaps.map((g, gapIdx) => (
                            <span
                              key={gapIdx}
                              className={`rounded px-1.5 py-0.5 text-[9.5px] font-medium capitalize ${
                                g.severity === "critical"
                                  ? "bg-red-100 text-red-700"
                                  : "bg-amber-100 text-amber-700"
                              }`}
                            >
                              {titleize(g.commodity_type)}: {g.stock_days_remaining ?? "?"}d
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="flex items-center gap-1 text-[10.5px] text-emerald-600">
                          <IconCheck className="h-3 w-3" /> Normal stock
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 bg-neutral-50/80 px-4 py-2.5">

        {/* Numbered Pagination Buttons */}
        <div className="flex flex-wrap items-center gap-1">
          <button
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            disabled={validCurrentPage === 1}
            className="flex h-7 items-center rounded-md border border-neutral-200 bg-white px-2.5 text-[11px] font-medium text-neutral-600 transition-colors hover:bg-neutral-100 disabled:opacity-35 disabled:hover:bg-white"
          >
            ← Prev
          </button>

          <div className="flex flex-wrap items-center gap-1">
            {pageNumbers.map((page) => (
              <button
                key={page}
                onClick={() => setCurrentPage(page)}
                className={`flex h-7 min-w-[28px] items-center justify-center rounded-md px-1.5 text-[11px] font-medium transition-colors ${
                  validCurrentPage === page
                    ? "bg-neutral-900 text-white font-semibold shadow-sm"
                    : "border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-100"
                }`}
                title={`Go to page ${page} (rows ${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, filtered.length)})`}
              >
                {page}
              </button>
            ))}
          </div>

          <button
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            disabled={validCurrentPage === totalPages}
            className="flex h-7 items-center rounded-md border border-neutral-200 bg-white px-2.5 text-[11px] font-medium text-neutral-600 transition-colors hover:bg-neutral-100 disabled:opacity-35 disabled:hover:bg-white"
          >
            Next →
          </button>
        </div>
      </div>

      {/* Footnote */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 bg-neutral-50/40 px-4 py-1.5 text-[10px] text-neutral-400">
        <div>
          Formula: <code className="text-neutral-600 font-mono text-[10px]">accessibility = 0.5 × external + 0.5 × internal</code>. External score &lt; 0.20 marks district cut off.
        </div>
        <div>
          Total catalog: {totalDistricts} districts
        </div>
      </div>
    </div>
  );
}
