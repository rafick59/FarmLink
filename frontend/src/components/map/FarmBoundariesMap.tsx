import { useEffect } from "react";
import type { FeatureCollection, Polygon } from "geojson";
import { useTranslation } from "react-i18next";
import { GeoJSON, MapContainer, useMap } from "react-leaflet";

import type { Farm } from "../../types/operations";
import { SatelliteMapLayers } from "./SatelliteMapLayers";

import "leaflet/dist/leaflet.css";

function FitFarmBounds({ farms }: { farms: Farm[] }) {
  const map = useMap();
  useEffect(() => {
    const positions = farms.flatMap((farm) => farm.boundary.coordinates.flatMap((ring) => ring.map(([longitude, latitude]) => [latitude, longitude])));
    if (positions.length > 0) map.fitBounds(positions as [number, number][], { padding: [28, 28] });
  }, [farms, map]);
  return null;
}

export function FarmBoundariesMap({ farms }: { farms: Farm[] }) {
  const { t } = useTranslation();
  const data: FeatureCollection<Polygon> = { type: "FeatureCollection", features: farms.map((farm) => ({ type: "Feature", id: farm.id, geometry: farm.boundary, properties: { name: farm.name, gateways: farm.lora_gateway_count, zones: farm.zone_count } })) };
  return <MapContainer center={[36.79, 10.16]} zoom={12} style={{ height: 360, width: "100%" }}><SatelliteMapLayers /><GeoJSON data={data} style={{ color: "#2e7d32", fillColor: "#81c784", fillOpacity: 0.25, weight: 2 }} onEachFeature={(feature, layer) => { layer.bindTooltip(`${feature.properties?.name} · ${t("common.loraCount", { value: feature.properties?.gateways })} · ${t("common.zoneCount", { value: feature.properties?.zones })}`); }} /><FitFarmBounds farms={farms} /></MapContainer>;
}
