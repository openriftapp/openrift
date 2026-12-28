import { noop } from "@openrift/shared/noop";
import type { StoreSearchResult } from "@openrift/shared/types/api/store";
import { LngLatBounds, Map as MapLibreMap, Marker, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useRef } from "react";

import type { Position } from "@/features/stores/lib/store-management-queries";
import { m } from "@/paraglide/messages.js";
import { useThemeStore } from "@/stores/theme-store";

// oxlint-disable-next-line import/no-unassigned-import -- the map's own stylesheet
import "maplibre-gl/dist/maplibre-gl.css";

setWorkerUrl(workerUrl);

const STYLES = {
  dark: "https://tiles.openfreemap.org/styles/dark",
  light: "https://tiles.openfreemap.org/styles/positron",
};

const PIN_COLOR = "#c8a15a";
const QUIET_PIN_COLOR = "#7c8794";

/** Near a visitor the map opens on the closest stores, so their pins stay apart. */
const CLOSEST_SHOWN = 6;

function visitorDot(): HTMLElement {
  const dot = document.createElement("div");
  dot.className = "size-4 rounded-full border-2 border-white bg-info shadow";
  return dot;
}

/** Load lazily: the map library is larger than the rest of the page. */
export default function StoreMap({
  stores,
  visitor,
  label,
  onSelect,
}: {
  stores: readonly StoreSearchResult[];
  visitor: Position | null;
  label: string;
  onSelect: (slug: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const selectRef = useRef(onSelect);
  const theme = useThemeStore((state) => state.theme);

  useEffect(() => {
    selectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    const container = containerRef.current;
    if (container === null) {
      return;
    }
    const bounds = new LngLatBounds();
    const markers: Marker[] = [];
    for (const { slug, name, position, nextEvent } of stores) {
      if (position === null) {
        continue;
      }
      const marker = new Marker({ color: nextEvent === null ? QUIET_PIN_COLOR : PIN_COLOR });
      const element = marker.getElement();
      element.title = name;
      element.style.cursor = "pointer";
      // The list below holds the same stores and is the way in for keyboards and screen readers.
      element.setAttribute("aria-hidden", "true");
      element.addEventListener("click", () => selectRef.current(slug));
      marker.setLngLat([position.longitude, position.latitude]);
      markers.push(marker);
      if (visitor === null || markers.length <= CLOSEST_SHOWN) {
        bounds.extend([position.longitude, position.latitude]);
      }
    }
    if (visitor !== null) {
      const center: [number, number] = [visitor.longitude, visitor.latitude];
      // First, so the stores' pins lie on top of it.
      markers.unshift(new Marker({ element: visitorDot() }).setLngLat(center));
      bounds.extend(center);
    }
    const map = new MapLibreMap({
      container,
      style: STYLES[theme],
      bounds,
      fitBoundsOptions: { padding: 48, maxZoom: 13 },
      cooperativeGestures: true,
      locale: {
        "Map.Title": label,
        "CooperativeGesturesHandler.WindowsHelpText": m.stores_map_zoom_ctrl(),
        "CooperativeGesturesHandler.MacHelpText": m.stores_map_zoom_cmd(),
        "CooperativeGesturesHandler.MobileHelpText": m.stores_map_two_fingers(),
      },
    });
    // Without a listener the library logs the tile's address, which tells roughly where the visitor is.
    map.on("error", noop);
    for (const marker of markers) {
      marker.addTo(map);
    }
    return () => map.remove();
  }, [stores, visitor, theme, label]);

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label={label}
      className="[&_.maplibregl-ctrl-attrib]:bg-background/80! [&_.maplibregl-ctrl-attrib]:text-muted-foreground! [&_.maplibregl-ctrl-attrib_a]:text-muted-foreground! h-80 w-full overflow-hidden rounded-lg border"
    />
  );
}
