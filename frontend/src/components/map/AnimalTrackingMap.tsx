import { useEffect } from "react";
import { CircleMarker, MapContainer, Polyline, useMap } from "react-leaflet";

import type { AnimalLocation } from "../../types/livestock";
import { SatelliteMapLayers } from "./SatelliteMapLayers";

const fallbackCenter: [number, number] = [36.79, 10.16];
const markerStyle = { color: "#0d47a1", fillColor: "#42a5f5", fillOpacity: 0.9 };
const routeStyle = { color: "#1565c0", weight: 3 };

function FitLocations({ locations }: { locations: AnimalLocation[] }) {
  const map = useMap();
  useEffect(() => { if (locations.length === 1) { map.setView([locations[0].latitude, locations[0].longitude], 15); return; } if (locations.length > 1) map.fitBounds(locations.map((location) => [location.latitude, location.longitude]), { padding: [28, 28] }); }, [locations, map]);
  return null;
}

export function AnimalTrackingMap({ currentLocation, history }: { currentLocation: AnimalLocation | null; history: AnimalLocation[] }) {
  const positions = history.map((location) => [location.latitude, location.longitude] as [number, number]);
  const current = currentLocation ?? (history.length > 0 ? history[history.length - 1] : null);
  const trackedLocations = currentLocation ? [...history, currentLocation] : history;
  return <MapContainer center={current ? [current.latitude, current.longitude] : fallbackCenter} zoom={13} style={{ height: 380, width: "100%" }}><SatelliteMapLayers /><FitLocations locations={trackedLocations} />{positions.length > 1 ? <Polyline positions={positions} pathOptions={routeStyle} /> : null}{current ? <CircleMarker center={[current.latitude, current.longitude]} radius={10} pathOptions={markerStyle} /> : null}</MapContainer>;
}
