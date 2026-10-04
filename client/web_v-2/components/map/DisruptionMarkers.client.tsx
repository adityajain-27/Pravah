"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import { useMap } from "react-leaflet";
import { useT } from "@/lib/i18n";
import { confidenceTier, disruptionGlyphSvg } from "@/lib/map/glyphs";
import { pointCoords, type Disruption } from "@/lib/types/api";

export interface DisruptionMarkersProps {
  disruptions: Disruption[];
  onSelect?: (disruption: Disruption) => void;
}

export default function DisruptionMarkers({ disruptions, onSelect }: DisruptionMarkersProps) {
  const map = useMap();
  const t = useT("map");
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  });

  useEffect(() => {
    const group = L.featureGroup();
    for (const d of disruptions) {
      const pt = pointCoords(d.geom_centroid) ?? pointCoords(d.geom);
      if (!pt) continue;
      const tier = confidenceTier(d.confidence);
      const label = t("disruption.aria", {
        type: t(`disruption.type.${d.type}`),
        status: t(`disruption.status.${d.status}`),
        confidence: t(`disruption.confidence.${tier}`),
      });
      const marker = L.marker([pt.lat, pt.lon], {
        icon: L.divIcon({
          className: "pravah-marker",
          html: disruptionGlyphSvg(d.status, tier),
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        }),
        keyboard: true,
        title: label,
        riseOnHover: true,
        bubblingMouseEvents: false,
      });
      const select = () => onSelectRef.current?.(d);
      marker.on("click", select);
      marker.on("add", () => {
        const el = marker.getElement();
        if (!el) return;
        el.setAttribute("aria-label", label);
        el.addEventListener("keydown", (ev) => {
          if (ev.key === " ") {
            ev.preventDefault();
            select();
          }
        });
      });
      marker.addTo(group);
    }
    group.addTo(map);
    return () => {
      group.off();
      group.remove();
    };
  }, [map, disruptions, t]);

  return null;
}
