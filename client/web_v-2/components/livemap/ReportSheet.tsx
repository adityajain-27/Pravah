"use client";

import Link from "next/link";
import { useRef, useState, useSyncExternalStore } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Location01Icon, MapsLocation01Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { useAnnounce } from "@/components/ui/live-region";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ApiError } from "@/lib/api/http";
import { createFieldReport, type CreateFieldReportInput } from "@/lib/api/fieldReports";
import { useT } from "@/lib/i18n";
import { useAuthStore } from "@/store/authStore";

type ReportType = CreateFieldReportInput["type"];
type ReportSeverity = CreateFieldReportInput["severity"];

const TYPES: ReportType[] = ["landslide", "flood", "road_damage", "bridge_damage", "congestion"];
const SEVERITIES: Exclude<ReportSeverity, "unknown">[] = ["low", "medium", "high", "critical"];

export interface ReportPoint {
  lat: number;
  lon: number;
  accuracy?: number;
}

const desktopQuery = "(min-width: 1024px)";
function subscribeDesktop(cb: () => void) {
  const mq = window.matchMedia(desktopQuery);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  point: ReportPoint | null;
  onPointChange: (p: ReportPoint | null) => void;
  /** Close the sheet and let the user position the map crosshair. */
  onPickOnMap: () => void;
};

export function ReportSheet({ open, onOpenChange, point, onPointChange, onPickOnMap }: Props) {
  const t = useT("livemap");
  const tm = useT("map");
  const tc = useT("common");
  const announce = useAnnounce();
  const authStatus = useAuthStore((s) => s.status);
  const desktop = useSyncExternalStore(subscribeDesktop, () => window.matchMedia(desktopQuery).matches, () => false);

  const [type, setType] = useState<ReportType>("landslide");
  const [severity, setSeverity] = useState<ReportSeverity>("medium");
  const [locating, setLocating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locError, setLocError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  // One idempotency key per report: a retry after a network failure reuses it, so the server can de-duplicate.
  const reportId = useRef<string | null>(null);

  const authed = authStatus === "authenticated";

  function useMyLocation() {
    setLocError(null);
    if (!("geolocation" in navigator)) {
      setLocError(t("report.locationUnavailable"));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        onPointChange({ lat: pos.coords.latitude, lon: pos.coords.longitude, accuracy: Math.round(pos.coords.accuracy) });
      },
      (err) => {
        setLocating(false);
        setLocError(err.code === 1 ? t("report.locationDenied") : t("report.locationUnavailable"));
      },
      { timeout: 10_000, maximumAge: 30_000, enableHighAccuracy: true },
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!point) {
      setLocError(t("report.locationMissing"));
      return;
    }
    if (!navigator.onLine) {
      setError(t("report.offline"));
      return;
    }
    setError(null);
    setBusy(true);
    reportId.current ??= crypto.randomUUID();
    try {
      // 201 (new) and 200 (duplicate of the same client_report_id) both resolve: either way the server has the report.
      await createFieldReport({
        client_report_id: reportId.current,
        lon: point.lon,
        lat: point.lat,
        ...(point.accuracy != null ? { gps_accuracy_m: Math.min(10000, point.accuracy) } : {}),
        type,
        severity,
        captured_at: new Date().toISOString(),
      });
      reportId.current = null;
      setDone(true);
      announce(t("report.successTitle"));
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422) setError(t("report.invalid"));
        else if (err.status === 429) setError(t("report.rateLimited"));
        else if (err.status === 401) setError(t("report.session"));
        else if (err.status === 403) setError(t("report.forbidden"));
        else setError(t("report.generic"));
      } else {
        // fetch() rejected: no connection. Form state is untouched.
        setError(navigator.onLine ? t("report.generic") : t("report.offline"));
      }
    } finally {
      setBusy(false);
    }
  }

  function another() {
    setDone(false);
    setError(null);
    onPointChange(null);
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={desktop ? "right" : "bottom"} closeLabel={tc("actions.close")}>
        {!authed ? (
          <>
            <SheetHeader>
              <SheetTitle>{t("report.signInTitle")}</SheetTitle>
              <SheetDescription>{t("report.signInBody")}</SheetDescription>
            </SheetHeader>
            <Button asChild size="lg">
              <Link href="/login?next=/live-map">{t("report.signInCta")}</Link>
            </Button>
          </>
        ) : done ? (
          <>
            <SheetHeader>
              <SheetTitle>{t("report.successTitle")}</SheetTitle>
              <SheetDescription>{t("report.successBody")}</SheetDescription>
            </SheetHeader>
            <Button variant="secondary" onClick={another}>
              {t("report.another")}
            </Button>
          </>
        ) : (
          <form onSubmit={submit} noValidate className="flex flex-col gap-5">
            <SheetHeader>
              <SheetTitle>{t("report.title")}</SheetTitle>
              <SheetDescription>{t("report.description")}</SheetDescription>
            </SheetHeader>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-medium">{t("report.type")}</legend>
              <RadioGroup value={type} onValueChange={(v) => setType(v as ReportType)}>
                {TYPES.map((r) => (
                  <div key={r} className="flex items-center gap-2">
                    <RadioGroupItem value={r} id={`rt-${r}`} />
                    <Label htmlFor={`rt-${r}`}>{tm(`disruption.type.${r}`)}</Label>
                  </div>
                ))}
              </RadioGroup>
            </fieldset>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-medium">{t("report.severity")}</legend>
              <RadioGroup value={severity} onValueChange={(v) => setSeverity(v as ReportSeverity)}>
                {SEVERITIES.map((r) => (
                  <div key={r} className="flex items-center gap-2">
                    <RadioGroupItem value={r} id={`rs-${r}`} />
                    <Label htmlFor={`rs-${r}`}>{t(`severity.${r}`)}</Label>
                  </div>
                ))}
              </RadioGroup>
            </fieldset>

            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">{t("report.location")}</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" loading={locating} onClick={useMyLocation}>
                  <HugeiconsIcon icon={Location01Icon} size={16} aria-hidden="true" />
                  {locating ? t("report.locating") : t("report.useLocation")}
                </Button>
                <Button type="button" variant="secondary" onClick={onPickOnMap}>
                  <HugeiconsIcon icon={MapsLocation01Icon} size={16} aria-hidden="true" />
                  {t("report.pickOnMap")}
                </Button>
              </div>
              <p role="status" className="min-h-5 break-words text-sm text-ink-2">
                {point
                  ? `${t("report.locationSet", { lat: point.lat.toFixed(4), lon: point.lon.toFixed(4) })}${
                      point.accuracy != null ? `, ${t("report.locationAccuracy", { meters: point.accuracy })}` : ""
                    }`
                  : ""}
              </p>
              {locError ? <p role="alert" className="break-words text-sm text-danger">{locError}</p> : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="rp-photo">{t("report.photo")}</Label>
              <input id="rp-photo" type="file" accept="image/*" disabled aria-describedby="rp-photo-hint" className="text-sm text-ink-3" />
              <p id="rp-photo-hint" className="text-xs text-ink-2">
                {t("report.photoDisabled")}
              </p>
            </div>

            {error ? (
              <p role="alert" className="break-words rounded-control border border-danger bg-sev-block-bg px-3 py-2 text-sm text-sev-block-fg">
                {error}
              </p>
            ) : null}

            <Button type="submit" size="lg" loading={busy}>
              {busy ? t("report.sending") : t("report.submit")}
            </Button>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}
