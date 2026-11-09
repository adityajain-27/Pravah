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
import { IconWifiOff, IconCheck } from "@/components/marketing/icons";
import { Chip, Empty, RowSkeleton, Segmented, SurfaceHead } from "@/components/ui/ix";
import { BAND_COLOR } from "@/components/command/map/icons";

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

  const [search, setSearch] = useState("");
  const [selectedBand, setSelectedBand] = useState<AccessibilityBand | "all">("all");
  const [cutOffOnly, setCutOffOnly] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      setDistricts(await fetchAccessibility({ limit: 125 }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load district connectivity");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return districts.filter((d) => {
      if (q && !d.name.toLowerCase().includes(q) && !(d.state_name?.toLowerCase().includes(q) ?? false)) return false;
      if (selectedBand !== "all" && d.band !== selectedBand) return false;
      if (cutOffOnly && !d.is_cut_off) return false;
      return true;
    });
  }, [districts, search, selectedBand, cutOffOnly]);

  const cutOffCount = districts.filter((d) => d.is_cut_off).length;
  const bandCount = (b: AccessibilityBand) => districts.filter((d) => d.band === b).length;

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(currentPage, totalPages);
  const startIndex = (page - 1) * PAGE_SIZE;
  const rows = useMemo(() => filtered.slice(startIndex, startIndex + PAGE_SIZE), [filtered, startIndex]);

  return (
    <section className="ix-surface flex w-full flex-col overflow-hidden">
      <SurfaceHead
        title="District accessibility"
        hint={`Passability from Guwahati to ${districts.length || "all"} district headquarters`}
        right={
          <>
            {cutOffCount > 0 && <Chip tone="red">{cutOffCount} cut off</Chip>}
            <button onClick={loadData} disabled={loading} className="ix-btn ix-btn-quiet ix-btn-sm">{loading ? "Loading…" : "Refresh"}</button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-3 border-b border-[color:var(--ix-line)] px-[18px] py-3">
        <input
          type="search"
          placeholder="Search district or state"
          value={search}
          onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
          className="ix-input !h-9 !min-h-0 !w-56 !rounded-full !py-0 !text-[12.5px]"
        />
        <Segmented
          label="Accessibility band"
          value={selectedBand}
          onChange={(b) => { setSelectedBand(b); setCurrentPage(1); }}
          options={[
            { id: "all", label: "All", count: districts.length },
            { id: "isolated", label: "Isolated", count: bandCount("isolated") },
            { id: "poor", label: "Poor", count: bandCount("poor") },
            { id: "degraded", label: "Degraded", count: bandCount("degraded") },
            { id: "good", label: "Good", count: bandCount("good") },
          ]}
        />
        <button
          onClick={() => { setCutOffOnly((v) => !v); setCurrentPage(1); }}
          aria-pressed={cutOffOnly}
          className={`ix-btn ix-btn-sm ml-auto ${cutOffOnly ? "ix-btn-danger" : "ix-btn-ghost"}`}
        >
          Cut off only ({cutOffCount})
        </button>
      </div>

      <div className="scrollbar-thin w-full overflow-x-auto">
        {loading && districts.length === 0 && <RowSkeleton rows={5} />}

        {error && (
          <div className="ix-empty">
            <p className="text-red-600">{error}</p>
            <button onClick={loadData} className="ix-btn ix-btn-quiet ix-btn-sm">Retry</button>
          </div>
        )}

        {!loading && !error && filtered.length === 0 && <Empty title="No districts match" hint="Clear the search or pick another band." />}

        {!error && filtered.length > 0 && (
          <table className="ix-table">
            <thead>
              <tr>
                <th>District</th>
                <th className="is-num">Drive from Guwahati</th>
                <th className="is-num">External</th>
                <th className="is-num">Internal</th>
                <th className="is-num">Index</th>
                <th>Band</th>
                <th>Supply</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => {
                const isCut = d.is_cut_off === true;
                return (
                  <tr key={d.district_id}>
                    <td>
                      <div className="flex items-center gap-1.5">
                        <b>{d.name.replace(/[\r\n>]/g, " ").trim()}</b>
                        {isCut && <span title="Cut off: external connectivity below 0.20" className="inline-flex text-red-600"><IconWifiOff className="h-3.5 w-3.5" /></span>}
                      </div>
                      <div className="text-[11.5px] text-[color:var(--ix-ink-4)]">{d.state_name ?? `District #${d.district_id}`}</div>
                    </td>
                    <td className="is-num">{formatDuration(d.baseline_duration_s)}</td>
                    <td className="is-num">
                      {d.connectivity != null ? (
                        <span className={d.connectivity < 0.2 ? "font-bold text-red-600" : d.connectivity < 0.5 ? "font-semibold text-amber-600" : ""}>{pct(d.connectivity, 0)}</span>
                      ) : <span className="text-[color:var(--ix-ink-4)]">Pending</span>}
                    </td>
                    <td className="is-num">{d.internal_connectivity != null ? pct(d.internal_connectivity, 0) : "—"}</td>
                    <td className="is-num"><b>{d.accessibility_index != null ? d.accessibility_index.toFixed(2) : "—"}</b></td>
                    <td>
                      {d.band ? <Chip color={BAND_COLOR[d.band]}>{titleize(d.band)}</Chip> : <Chip tone="slate">{isCut ? "Cut off" : "Monitoring"}</Chip>}
                    </td>
                    <td>
                      {d.supply_gaps && d.supply_gaps.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {d.supply_gaps.map((g, k) => (
                            <Chip key={k} color={g.severity === "critical" ? "#d92d20" : "#d97706"} dot={false}>
                              {titleize(g.commodity_type)} · {g.stock_days_remaining ?? "?"}d
                            </Chip>
                          ))}
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[12px] text-emerald-600"><IconCheck className="h-3 w-3" /> Normal</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[color:var(--ix-line)] px-[18px] py-3">
        <p className="text-[11.5px] text-[color:var(--ix-ink-3)]">
          {filtered.length === 0 ? "0 results" : `${startIndex + 1}–${Math.min(startIndex + PAGE_SIZE, filtered.length)} of ${filtered.length}`}
          <span className="mx-2 text-[color:var(--ix-ink-4)]">·</span>
          accessibility = 0.5 × external + 0.5 × internal; external below 0.20 is cut off
        </p>
        <div className="flex items-center gap-1.5">
          <button onClick={() => setCurrentPage(Math.max(1, page - 1))} disabled={page === 1} className="ix-btn ix-btn-quiet ix-btn-sm">Previous</button>
          <span className="px-2 text-[12px] font-semibold tabular-nums text-[color:var(--ix-ink-2)]">{page} / {totalPages}</span>
          <button onClick={() => setCurrentPage(Math.min(totalPages, page + 1))} disabled={page === totalPages} className="ix-btn ix-btn-quiet ix-btn-sm">Next</button>
        </div>
      </div>
    </section>
  );
}