"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import L from "leaflet";
import { CircleMarker, useMap, useMapEvents } from "react-leaflet";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon, Location01Icon, MinusSignIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { resolveCssVar } from "@/lib/map/colors";
import { useMapTheme, usePrefersReducedMotion } from "@/lib/map/useMapEnv";

type LocateState = "idle" | "locating" | "denied" | "unavailable";

export function MapControls({ layerMenu }: { layerMenu?: ReactNode }) {
  const t = useT("map");
  const map = useMap();
  const reduced = usePrefersReducedMotion();
  const theme = useMapTheme();
  const ref = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(() => map.getZoom());
  const [locate, setLocate] = useState<LocateState>("idle");
  const [fix, setFix] = useState<[number, number] | null>(null);

  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    L.DomEvent.disableClickPropagation(el);
    L.DomEvent.disableScrollPropagation(el);
  }, []);

  function locateMe() {
    if (!("geolocation" in navigator)) {
      setLocate("unavailable");
      return;
    }
    setLocate("locating");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const ll: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        setFix(ll);
        setLocate("idle");
        map.setView(ll, Math.max(map.getZoom(), 12), { animate: !reduced });
      },
      (err) => setLocate(err.code === 1 ? "denied" : "unavailable"),
      { timeout: 10_000, maximumAge: 60_000 },
    );
  }

  const message =
    locate === "locating" ? t("controls.locating") : locate === "denied" ? t("controls.locateDenied") : locate === "unavailable" ? t("controls.locateUnavailable") : "";

  return (
    <>
      <div
        ref={ref}
        role="group"
        aria-label={t("controls.group")}
        className="absolute end-3 top-3 z-[1000] flex max-w-[min(16rem,calc(100%-1.5rem))] flex-col items-end gap-2"
      >
        <div className="flex flex-col gap-1 rounded-panel border border-line bg-surface p-1 shadow-float">
          <Button
            variant="ghost"
            size="md"
            iconOnly
            aria-label={t("controls.zoomIn")}
            disabled={zoom >= map.getMaxZoom()}
            onClick={() => map.zoomIn(1, { animate: !reduced })}
          >
            <HugeiconsIcon icon={Add01Icon} size={18} strokeWidth={2} aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="md"
            iconOnly
            aria-label={t("controls.zoomOut")}
            disabled={zoom <= map.getMinZoom()}
            onClick={() => map.zoomOut(1, { animate: !reduced })}
          >
            <HugeiconsIcon icon={MinusSignIcon} size={18} strokeWidth={2} aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="md"
            iconOnly
            aria-label={t("controls.locate")}
            loading={locate === "locating"}
            onClick={locateMe}
          >
            <HugeiconsIcon icon={Location01Icon} size={18} strokeWidth={2} aria-hidden="true" />
          </Button>
        </div>
        {layerMenu}
        <p
          role="status"
          className={message ? "rounded-control border border-line bg-surface px-2 py-1 text-2xs text-ink-2 shadow-float" : "sr-only"}
        >
          {message}
        </p>
      </div>
      {fix ? (
        <CircleMarker
          key={theme}
          center={fix}
          radius={7}
          interactive={false}
          pathOptions={{ color: resolveCssVar("--surface"), weight: 3, fillColor: resolveCssVar("--info"), fillOpacity: 1 }}
        />
      ) : null}
    </>
  );
}
