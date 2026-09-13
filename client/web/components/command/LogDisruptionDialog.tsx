"use client";

import { useState } from "react";
import { createDisruption, type CreateDisruptionResponse } from "@/lib/api/incidents";

interface LogDisruptionDialogProps {
  isOpen: boolean;
  coords: { lat: number; lng: number; zoom: number } | null;
  onClose: () => void;
  onDisruptionCreated?: (result: CreateDisruptionResponse) => void;
}

const DISRUPTION_TYPES = [
  { value: "landslide", label: "Landslide" },
  { value: "flood", label: "Flood / Waterlogging" },
  { value: "road_damage", label: "Road Damage" },
  { value: "bridge_damage", label: "Bridge Damage / Failure" },
  { value: "road_blockage", label: "Road Blockage" },
  { value: "congestion", label: "Heavy Congestion" },
  { value: "traffic_disruption", label: "Traffic Disruption" },
  { value: "other", label: "Other" },
];

const SEVERITIES = [
  { value: "critical", label: "Critical (Severe Blockage)" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

export function LogDisruptionDialog({
  isOpen,
  coords,
  onClose,
  onDisruptionCreated,
}: LogDisruptionDialogProps) {
  const [type, setType] = useState("landslide");
  const [severity, setSeverity] = useState("critical");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [bufferKm, setBufferKm] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successResult, setSuccessResult] = useState<CreateDisruptionResponse | null>(null);

  if (!isOpen || !coords) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!coords) return;

    setLoading(true);
    setError(null);

    try {
      const res = await createDisruption({
        coordinates: [coords.lng, coords.lat], // [lon, lat]
        type,
        severity,
        title: title.trim() || `${type.replace(/_/g, " ").toUpperCase()} near ${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`,
        description: description.trim() || undefined,
        buffer_km: Number(bufferKm),
        speed_factor: 0.007, // 0.7% of base speed
      });

      setSuccessResult(res);
      onDisruptionCreated?.(res);
    } catch (err: any) {
      setError(err.message || "Failed to create disruption");
    } finally {
      setLoading(false);
    }
  }

  const handleDone = () => {
    setSuccessResult(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl ring-1 ring-neutral-200">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
          <div>
            <h2 className="text-base font-semibold text-neutral-900">Log Disruption at Point</h2>
            <p className="text-xs text-neutral-500">
              Draws a {bufferKm}km buffer, reduces speeds to 0.7%, and triggers 1-by-1 truck rerouting.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
          >
            ✕
          </button>
        </div>

        {/* Success View */}
        {successResult ? (
          <div className="mt-4 space-y-4">
            <div className="rounded-xl bg-emerald-50 p-4 ring-1 ring-emerald-200">
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white text-xs">✓</span>
                <h3 className="text-sm font-semibold text-emerald-900">Disruption Logged & Trucks Rerouted</h3>
              </div>
              <p className="mt-1 text-xs text-emerald-700">
                Disruption #{successResult.disruption?.disruption_id} was created with a {successResult.buffer_km}km geodesic buffer.
              </p>
            </div>

            {/* Snapping summary */}
            {successResult.snapped_road?.snapped && (
              <div className="rounded-xl bg-blue-50 p-3 text-xs text-blue-900 ring-1 ring-blue-200">
                <strong>📍 Road Snapped:</strong> Click was {successResult.snapped_road.snap_distance_m}m from road. Buffer was automatically centered on{" "}
                <span className="font-semibold">{successResult.snapped_road.segment_name || `Segment #${successResult.snapped_road.snapped_segment_id}`}</span>.
              </div>
            )}

            {/* Stats Grid */}
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl bg-neutral-50 p-2.5 ring-1 ring-neutral-200">
                <span className="block text-lg font-bold text-neutral-800">{successResult.impacted_segments_count}</span>
                <span className="text-[11px] text-neutral-500">Segments slowed</span>
              </div>
              <div className="rounded-xl bg-neutral-50 p-2.5 ring-1 ring-neutral-200">
                <span className="block text-lg font-bold text-neutral-800">{successResult.impacted_nodes_count}</span>
                <span className="text-[11px] text-neutral-500">Impacted nodes</span>
              </div>
              <div className="rounded-xl bg-neutral-50 p-2.5 ring-1 ring-neutral-200">
                <span className="block text-lg font-bold text-neutral-800">{successResult.rerouted_trucks_count}</span>
                <span className="text-[11px] text-neutral-500">Trucks rerouted</span>
              </div>
            </div>

            {/* Rerouted Trucks List */}
            {successResult.rerouted_trucks?.length > 0 && (
              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                <p className="text-xs font-medium text-neutral-500 uppercase tracking-wide">Rerouted Active Trucks</p>
                {successResult.rerouted_trucks.map((truck) => (
                  <div key={truck.trip_id} className="flex items-center justify-between rounded-lg bg-neutral-50 px-3 py-1.5 text-xs ring-1 ring-neutral-200">
                    <span className="font-semibold text-neutral-800">Trip #{truck.trip_id} ({truck.reg_no || "Truck"})</span>
                    <span className="text-neutral-500">
                      {truck.status === "rerouted" ? `${truck.distance_km} km · ${truck.duration_minutes} min` : truck.status}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <button
              onClick={handleDone}
              className="w-full rounded-xl bg-neutral-900 py-2.5 text-xs font-semibold text-white hover:bg-neutral-800"
            >
              Done
            </button>
          </div>
        ) : (
          /* Input Form */
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            {/* Coordinates & Road Snapping Note */}
            <div className="rounded-xl bg-neutral-50 p-3 text-xs ring-1 ring-neutral-200">
              <div className="flex items-center justify-between text-neutral-600">
                <span>Selected Coordinates:</span>
                <span className="font-mono font-semibold text-neutral-900">
                  {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-neutral-500">
                ✨ Automatic road snapping will center the {bufferKm}km buffer on the nearest road centerline within 1.5km.
              </p>
            </div>

            {/* Disruption Type */}
            <div>
              <label className="text-xs font-semibold text-neutral-700">Disruption Type</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="mt-1 w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs font-medium text-neutral-800 focus:outline-hidden focus:ring-2 focus:ring-neutral-900"
              >
                {DISRUPTION_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Severity */}
            <div>
              <label className="text-xs font-semibold text-neutral-700">Severity</label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
                className="mt-1 w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs font-medium text-neutral-800 focus:outline-hidden focus:ring-2 focus:ring-neutral-900"
              >
                {SEVERITIES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Buffer Radius */}
            <div>
              <div className="flex items-center justify-between text-xs">
                <label className="font-semibold text-neutral-700">Buffer Radius</label>
                <span className="font-mono font-bold text-neutral-900">{bufferKm} km</span>
              </div>
              <input
                type="range"
                min="0.5"
                max="3"
                step="0.5"
                value={bufferKm}
                onChange={(e) => setBufferKm(Number(e.target.value))}
                className="mt-1.5 w-full accent-neutral-900 cursor-pointer"
              />
              <span className="text-[10.5px] text-neutral-400">Road segments within this radius drop to 0.7% speed.</span>
            </div>

            {/* Title / Description */}
            <div>
              <label className="text-xs font-semibold text-neutral-700">Description / Note (Optional)</label>
              <input
                type="text"
                placeholder="e.g. NH-27 bridge washout, emergency detour required"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1 w-full rounded-xl border border-neutral-200 px-3 py-2 text-xs text-neutral-800 placeholder:text-neutral-400 focus:outline-hidden focus:ring-2 focus:ring-neutral-900"
              />
            </div>

            {error && (
              <div className="rounded-xl bg-red-50 p-2.5 text-xs text-red-700 ring-1 ring-red-200">
                {error}
              </div>
            )}

            {/* Submit buttons */}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={loading}
                className="rounded-xl border border-neutral-200 px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {loading ? "Logging & Re-routing..." : "Log Disruption & Re-route"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
