"use client";

import { useCallback, useEffect, useState } from "react";
import { PlaceSearchInput } from "@/components/command/PlaceSearchInput";
import { DeleteButton } from "@/components/command/DeleteButton";
import { createShipment, deleteShipment, fetchShipments } from "@/lib/api/shipments";
import type { PlaceResult } from "@/lib/api/geocode";
import type { CommodityType, RoutePriority, Shipment, ShipmentStatus } from "@/lib/types/api";
import { IconPackage, IconCheck, IconPlus, IconMapPin } from "@/components/marketing/icons";
import { Chip, Empty, ErrorBar, Field, PageShell, RowSkeleton, Segmented, Stat, StatStrip, Surface, SurfaceHead, TONE } from "@/components/ui/ix";

// Mirrors server/src/modules/shipments/shipment.validation.js's enums —
// keep in sync if that schema enum ever changes.
const COMMODITY_TYPES: CommodityType[] = [
  "medicine", "essential_food", "fuel", "agri_perishable", "construction", "general",
];
const ROUTE_PRIORITIES: RoutePriority[] = ["emergency", "essential", "general"];

const STATUS_COLOR: Record<ShipmentStatus, string> = {
  pending: TONE.amber,
  assigned: TONE.sky,
  in_transit: TONE.green,
  delivered: TONE.slate,
  cancelled: TONE.red,
};
const PRIORITY_COLOR: Record<RoutePriority, string> = { emergency: TONE.red, essential: TONE.amber, general: TONE.slate };

const label = (s: string) => s.replace(/_/g, " ");

function fmtLatLng(p: { lat: number; lng: number } | null) {
  return p ? `${p.lat.toFixed(3)}, ${p.lng.toFixed(3)}` : "—";
}

export default function ShipmentsPage() {
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [commodityType, setCommodityType] = useState<CommodityType>("general");
  const [priority, setPriority] = useState<RoutePriority>("general");
  const [quantity, setQuantity] = useState("");
  const [origin, setOrigin] = useState<PlaceResult | null>(null);
  const [destination, setDestination] = useState<PlaceResult | null>(null);

  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [created, setCreated] = useState<Shipment | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setShipments(await fetchShipments());
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not load shipments.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const [filter, setFilter] = useState<"all" | ShipmentStatus>("all");
  const n = (st: ShipmentStatus) => shipments.filter((x) => x.status === st).length;
  const shown = filter === "all" ? shipments : shipments.filter((x) => x.status === filter);
  const emergencies = shipments.filter((x) => x.priority === "emergency" && x.status !== "delivered" && x.status !== "cancelled").length;
  const canSubmit = origin != null && destination != null && !creating;

  const submit = async () => {
    if (!canSubmit) return;
    setCreating(true);
    setCreateError(null);
    setCreated(null);
    try {
      const shipment = await createShipment({
        commodity_type: commodityType,
        priority,
        quantity: quantity ? Number(quantity) : undefined,
        origin: { lat: origin.lat, lng: origin.lon },
        dest: { lat: destination.lat, lng: destination.lon },
      });
      setCreated(shipment);
      setQuantity("");
      setOrigin(null);
      setDestination(null);
      await load();
    } catch (e) {
      setCreateError(e instanceof Error ? e.message : "Shipment creation failed.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <PageShell
      eyebrow="Logistics"
      title="Shipments"
      subtitle="Create a shipment before it can be assigned to a truck on Dispatch."
      actions={<button onClick={load} disabled={loading} className="ix-btn ix-btn-quiet ix-btn-sm">{loading ? "Refreshing…" : "Refresh"}</button>}
    >
      <StatStrip>
        <Stat label="All shipments" value={shipments.length} sub="in your district" tone="teal" />
        <Stat label="Pending" value={n("pending")} sub="waiting for dispatch" tone="amber" />
        <Stat label="In transit" value={n("in_transit")} sub={`${n("assigned")} assigned`} tone="sky" />
        <Stat label="Emergency open" value={emergencies} sub="priority loads not yet delivered" tone={emergencies ? "red" : "green"} />
      </StatStrip>

      {loadError && <ErrorBar message={loadError} onRetry={load} />}

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
        <Surface pad className="ix-sticky flex flex-col gap-4">
          <div>
            <h2 className="text-[14px] font-semibold text-[color:var(--ix-ink)]">New shipment</h2>
            <p className="ix-hint mt-0.5">Search a place by name for pickup and drop.</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Commodity">
              <select value={commodityType} onChange={(e) => setCommodityType(e.target.value as CommodityType)} className="ix-select">
                {COMMODITY_TYPES.map((c) => <option key={c} value={c}>{label(c)}</option>)}
              </select>
            </Field>
            <Field label="Priority">
              <select value={priority} onChange={(e) => setPriority(e.target.value as RoutePriority)} className="ix-select">
                {ROUTE_PRIORITIES.map((p) => <option key={p} value={p}>{label(p)}</option>)}
              </select>
            </Field>
          </div>

          <Field label="Quantity" hint="optional">
            <input type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} className="ix-input" />
          </Field>

          <PlaceSearchInput label="Origin" value={origin} onSelect={setOrigin} />
          <PlaceSearchInput label="Destination" value={destination} onSelect={setDestination} />

          <button onClick={submit} disabled={!canSubmit} className="ix-btn ix-btn-primary w-full">
            <IconPlus />
            {creating ? "Creating…" : "Create shipment"}
          </button>

          {createError && <p className="text-[12px] text-red-600">{createError}</p>}
          {created && (
            <div className="ix-note flex items-center gap-1.5 font-semibold"><IconCheck className="h-3.5 w-3.5" /> Shipment #{created.shipment_id} created</div>
          )}
        </Surface>

        <Surface>
          <SurfaceHead
            title="Shipments"
            hint={`${shown.length} of ${shipments.length} shown`}
            right={
              <Segmented
                label="Filter by status"
                value={filter}
                onChange={setFilter}
                options={[
                  { id: "all", label: "All", count: shipments.length },
                  { id: "pending", label: "Pending", count: n("pending") },
                  { id: "in_transit", label: "In transit", count: n("in_transit") },
                  { id: "delivered", label: "Delivered", count: n("delivered") },
                ]}
              />
            }
          />
          {loading && shipments.length === 0 ? (
            <RowSkeleton />
          ) : shown.length === 0 ? (
            <Empty title={shipments.length === 0 ? "No shipments yet" : "Nothing matches this filter"} hint={shipments.length === 0 ? "Create one using the form." : "Try another status."} icon={<IconPackage className="h-5 w-5" />} />
          ) : (
            <ul className="ix-list">
              {shown.map((s) => (
                <li key={s.shipment_id} className="ix-row" style={{ ["--rail" as string]: STATUS_COLOR[s.status] }}>
                  <span className="ix-icon-tile" style={{ ["--c" as string]: STATUS_COLOR[s.status] }}><IconPackage /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="ix-row-title capitalize">{label(s.commodity_type)}</h3>
                      <span className="ix-mono">#{s.shipment_id}</span>
                      <Chip color={STATUS_COLOR[s.status]}>{label(s.status)}</Chip>
                      {s.priority && s.priority !== "general" && <Chip color={PRIORITY_COLOR[s.priority]}>{s.priority}</Chip>}
                    </div>
                    <div className="ix-row-meta">
                      <span className="flex items-center gap-1"><IconMapPin className="h-3 w-3" /> <span className="ix-mono">{fmtLatLng(s.origin)}</span> → <span className="ix-mono">{fmtLatLng(s.dest)}</span></span>
                    </div>
                  </div>
                  <DeleteButton
                    what={`shipment #${s.shipment_id}`}
                    warning="Deletes the shipment and any trips carrying it."
                    onDelete={async () => { await deleteShipment(s.shipment_id); await load(); }}
                  />
                </li>
              ))}
            </ul>
          )}
        </Surface>
      </div>
    </PageShell>
  );
}