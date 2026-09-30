import { divIcon, type LatLng, type LeafletEvent, type Marker as LeafletMarker } from "leaflet";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { MapContainer, Marker, useMap, useMapEvents } from "react-leaflet";

import type { Corners } from "./calibration";
import { cssMatrix3d, type Point } from "./homography";
import "./mapBackground.css";

const PANE = "farmBackground";
const LOUPE_SIZE = 132;
const LOUPE_ZOOM = 2; // levels closer than the map
const STEP = 1; // screen pixels per arrow key
const BIG_STEP = 10; // with Shift

/**
 * The background image drawn on the map through its 4 corners (a homography, as a CSS
 * matrix3d). Under the zones and markers, over the satellite tiles. Hidden while the map
 * zooms (Leaflet's zoom animation) and redrawn at the end.
 */
export function WarpedImage({ url, width, height, corners, opacity }: { url: string; width: number; height: number; corners: Corners; opacity: number }) {
  const map = useMap();
  const image = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!map.getPane(PANE)) {
      const pane = map.createPane(PANE);
      pane.style.zIndex = "250";
      pane.style.pointerEvents = "none";
    }
    const element = document.createElement("img");
    element.className = "map-bg-image leaflet-zoom-hide";
    element.alt = "";
    element.draggable = false;
    map.getPane(PANE)?.appendChild(element);
    image.current = element;
    return () => {
      element.remove();
      image.current = null;
    };
  }, [map]);

  useEffect(() => {
    const element = image.current;
    if (!element) return undefined;
    element.src = url;
    element.style.width = `${width}px`;
    element.style.height = `${height}px`;
    element.style.opacity = String(opacity);
    const draw = () => {
      const screen = corners.map(([lon, lat]) => {
        const point = map.latLngToLayerPoint([lat, lon]);
        return [point.x, point.y] as Point;
      });
      try {
        element.style.transform = cssMatrix3d(width, height, screen);
        element.style.visibility = "visible";
      } catch {
        element.style.visibility = "hidden"; // corners on top of each other while dragging
      }
    };
    draw();
    map.on("zoomend viewreset resize", draw);
    return () => {
      map.off("zoomend viewreset resize", draw);
    };
  }, [map, url, width, height, corners, opacity]);

  return null;
}

export type Dragging = { index: number; latlng: LatLng; touch: boolean } | null;

/**
 * The 4 handles of the image's corners. Mouse and finger (Leaflet's pointer events), and the
 * keyboard: a focused handle moves 1 pixel per arrow, 10 with Shift.
 */
export function CornerHandles({ corners, onChange, onDragging }: { corners: Corners; onChange: (corners: Corners) => void; onDragging: (dragging: Dragging) => void }) {
  const { t } = useTranslation();
  const map = useMap();
  const latest = useRef(corners);
  latest.current = corners;
  const touch = useRef(false);
  const icons = useMemo(
    () =>
      [0, 1, 2, 3].map((index) =>
        divIcon({ className: "map-bg-handle", html: `<span>${index + 1}</span>`, iconSize: [44, 44], iconAnchor: [22, 22] }),
      ),
    [],
  );

  const move = (index: number, latlng: LatLng) =>
    onChange(latest.current.map((corner, position) => (position === index ? ([latlng.lng, latlng.lat] as Point) : corner)));

  const setUp = (index: number) => (event: LeafletEvent) => {
    const element = (event.target as LeafletMarker).getElement();
    if (!element) return;
    element.tabIndex = 0;
    element.setAttribute("role", "slider");
    element.setAttribute("aria-label", t("mapBackground.handle", { number: index + 1 }));
    element.onpointerdown = (pointer) => {
      touch.current = pointer.pointerType === "touch";
    };
    element.onkeydown = (key) => {
      const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key.key];
      if (!delta) return;
      key.preventDefault();
      const step = key.shiftKey ? BIG_STEP : STEP;
      const [lon, lat] = latest.current[index];
      const point = map.latLngToContainerPoint([lat, lon]);
      move(index, map.containerPointToLatLng([point.x + delta[0] * step, point.y + delta[1] * step]));
    };
  };

  return (
    <>
      {corners.map(([lon, lat], index) => (
        <Marker
          key={index}
          position={[lat, lon]}
          icon={icons[index]}
          draggable
          autoPan
          zIndexOffset={1000}
          eventHandlers={{
            add: setUp(index),
            drag: (event) => {
              const latlng = (event.target as LeafletMarker).getLatLng();
              move(index, latlng);
              onDragging({ index, latlng, touch: touch.current });
            },
            dragend: () => onDragging(null),
          }}
        />
      ))}
    </>
  );
}

function Follow({ center, zoom }: { center: LatLng; zoom: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, zoom, { animate: false });
  }, [map, center, zoom]);
  return null;
}

/**
 * A magnifying glass above the finger while a handle is dragged on a touch screen
 * (the finger hides what it touches). Shows the same layers, closer, with a cross.
 */
export function Loupe({ dragging, children }: { dragging: Dragging; children: ReactNode }) {
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  if (!dragging || !dragging.touch) return null;
  const point = map.latLngToContainerPoint(dragging.latlng);
  const size = map.getSize();
  const left = Math.min(Math.max(point.x - LOUPE_SIZE / 2, 4), size.x - LOUPE_SIZE - 4);
  const above = point.y - LOUPE_SIZE - 56;
  const top = above >= 4 ? above : point.y + 56; // under the finger when there is no room above
  return createPortal(
    <div className="map-bg-loupe" style={{ left, top, width: LOUPE_SIZE, height: LOUPE_SIZE }} aria-hidden>
      <MapContainer
        center={dragging.latlng}
        zoom={Math.min(zoom + LOUPE_ZOOM, map.getMaxZoom() || 22)}
        zoomControl={false}
        attributionControl={false}
        dragging={false}
        scrollWheelZoom={false}
        doubleClickZoom={false}
        touchZoom={false}
        boxZoom={false}
        keyboard={false}
        zoomAnimation={false}
        style={{ width: "100%", height: "100%" }}
      >
        <Follow center={dragging.latlng} zoom={Math.min(zoom + LOUPE_ZOOM, map.getMaxZoom() || 22)} />
        {children}
      </MapContainer>
      <span className="map-bg-loupe-cross" />
    </div>,
    map.getContainer(),
  );
}
