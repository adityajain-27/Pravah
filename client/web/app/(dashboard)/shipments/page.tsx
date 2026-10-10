"use client";

import { useCallback, useEffect, useState } from "react";
import { CommandNav } from "@/components/command/CommandNav";
import { PlaceSearchInput } from "@/components/command/PlaceSearchInput";
import { DeleteButton } from "@/components/command/DeleteButton";
import { createShipment, deleteShipment, fetchShipments } from "@/lib/api/shipments";
import type { PlaceResult } from "@/lib/api/geocode";
import type { CommodityType, RoutePriority, Shipment, ShipmentStatus } from "@/lib/types/api";
import { IconPackage, IconCheck, IconPlus, IconMapPin } from "@/components/marketing/icons";

// Mirrors server/src/modules/shipments/shipment.validation.js's enums —
// keep in sync if that schema enum ever changes.
const COMMODITY_TYPES: CommodityType[] = [
  "medicine", "essential_food", "fuel", "agri_perishable", "construction", "general",
];
const ROUTE_PRIORITIES: RoutePriority[] = ["emergency", "essential", "general"];

const STATUS_STYLE: Record<ShipmentStatus, string> = {
  pending: "bg-amber-50 text-amber-600 ring-amber-100",
  assigned: "bg-sky-50 text-sky-600 ring-sky-100",
  in_transit: "bg-emerald-50 text-emerald-600 ring-emerald-100",
  delivered: "bg-neutral-50 text-neutral-500 ring-neutral-100",
  cancelled: "bg-red-50 text-red-600 ring-red-100",
};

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
    <div className="bg-command flex min-h-dvh flex-col">
      <CommandNav />
      <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[20px] font-semibold text-neutral-900">Shipments</h1>
            <p className="mt-0.5 text-[13px] text-neutral-500">
              Create a shipment before it can be assigned to a truck on Dispatch.
            </p>
          </div>
          <button
            onClick={load}
            disabled={loading}
            className="rounded-full bg-white px-3.5 py-1.5 text-[12.5px] font-medium text-neutral-500 ring-1 ring-neutral-200 hover:text-neutral-900 disabled:opacity-50"
          >
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>

        {loadError && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl bg-red-50 px-4 py-3 text-[12.5px] text-red-700 ring-1 ring-red-100">
            <span>{loadError}</span>
            <button onClick={load} className="font-semibold">Retry</button>
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[380px_1fr]">
          <div className="glass-panel-light flex flex-col gap-4 rounded-2xl p-4 lg:sticky lg:top-6 self-start">
            <h2 className="text-[13px] font-semibold uppercase tracking-wide text-neutral-400">
              New shipment
            </h2>

            <Field label="Commodity">
              <select
                value={commodityType}
                onChange={(e) => setCommodityType(e.target.value as CommodityType)}
                className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[13px] text-neutral-900 outline-none focus:border-teal-400"
              >
                {COMMODITY_TYPES.map((c) => (
                  <option key={c} value={c}>{label(c)}</option>
                ))}
              </select>
            </Field>

            <Field label="Priority">
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as RoutePriority)}
                className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[13px] text-neutral-900 outline-none focus:border-teal-400"
              >
                {ROUTE_PRIORITIES.map((p) => (
                  <option key={p} value={p}>{label(p)}</option>
                ))}
              </select>
            </Field>

            <Field label="Quantity" hint="optional">
              <input
                type="number"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[13px] text-neutral-900 outline-none focus:border-teal-400"
              />
            </Field>

            <PlaceSearchInput label="Origin" value={origin} onSelect={setOrigin} />
            <PlaceSearchInput label="Destination" value={destination} onSelect={setDestination} />

            <button
              onClick={submit}
              disabled={!canSubmit}
              className="mt-1 flex items-center justify-center gap-1.5 rounded-full bg-teal-600 px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-teal-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <IconPlus className="h-3.5 w-3.5" />
              {creating ? "Creating…" : "Create shipment"}
            </button>

            {createError && <p className="text-[11.5px] text-red-600">{createError}</p>}

            {created && (
              <div className="rounded-xl bg-emerald-50 px-3 py-2.5 text-[12px] text-emerald-800 ring-1 ring-emerald-100">
                <div className="flex items-center gap-1.5 font-semibold">
                  <IconCheck className="h-3.5 w-3.5" /> Shipment #{created.shipment_id} created
                </div>
              </div>
            )}
          </div>

          <div className="flex min-w-0 flex-col">
            <h2 className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-neutral-400">
              Shipments ({shipments.length})
            </h2>
            
            <div className="flex flex-col gap-3">

            {loading && shipments.length === 0 && (
              <div className="glass-panel-light rounded-2xl px-6 py-12 text-center text-[13px] text-neutral-400">
                Loading…
              </div>
            )}

            {!loading && shipments.length === 0 && (
              <div className="glass-panel-light rounded-2xl px-6 py-12 text-center text-[13px] text-neutral-400">
                No shipments yet. Create one on the left.
              </div>
            )}

            {shipments.map((s) => (
              <div key={s.shipment_id} className="glass-panel-light flex items-center gap-3 rounded-2xl p-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-500">
                  <IconPackage className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-[13.5px] font-semibold text-neutral-900">
                      #{s.shipment_id} · {label(s.commodity_type)}
                    </h3>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ring-inset ${STATUS_STYLE[s.status]}`}>
                      {label(s.status)}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-neutral-400">
                    {s.priority && <span>{label(s.priority)}</span>}
                    <span className="flex items-center gap-1">
                      <IconMapPin className="h-3 w-3" /> {fmtLatLng(s.origin)} → {fmtLatLng(s.dest)}
                    </span>
                  </div>
                </div>
                <DeleteButton
                  what={`shipment #${s.shipment_id}`}
                  warning="Deletes the shipment and any trips carrying it."
                  onDelete={async () => { await deleteShipment(s.shipment_id); await load(); }}
                />
              </div>
            ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="flex items-baseline justify-between">
        <span className="text-[11.5px] font-medium text-neutral-500">{label}</span>
        {hint && <span className="text-[10.5px] text-neutral-400">{hint}</span>}
      </span>
      {children}
    </label>
  );
}
