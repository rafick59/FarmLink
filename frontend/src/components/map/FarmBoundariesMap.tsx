import { useEffect } from "react";
import type { FeatureCollection, Polygon } from "geojson";
import { useTranslation } from "react-i18next";
import { GeoJSON, MapContainer, Tooltip, useMap } from "react-leaflet";

import type { Farm } from "../../types/operations";
import { SatelliteMapLayers } from "./SatelliteMapLayers";

import "leaflet/dist/leaflet.css";

const farmStyle = { color: "#2e7d32", fillColor: "#81c784", fillOpacity: 0.25, weight: 2 };
const selectedStyle = { color: "#e65100", fillColor: "#ffb74d", fillOpacity: 0.35, weight: 4 };

const outlinePositions = (farms: Farm[]) => farms.flatMap((farm) => farm.boundary.coordinates.flatMap((ring) => ring.map(([longitude, latitude]) => [latitude, longitude] as [number, number])));

/** Frames the shown farms, or the selected one. Re-run only when the farms or the selection change. */
function FitFarmBounds({ farms, selected, trigger }: { farms: Farm[]; selected?: Farm; trigger: string }) {
  const map = useMap();
  useEffect(() => {
    const positions = outlinePositions(selected ? [selected] : farms);
    if (positions.length > 0) map.fitBounds(positions, { padding: [28, 28], maxZoom: selected ? 17 : undefined });
    // `trigger` stands for the farms and the selection (the arrays are rebuilt at each render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trigger, map]);
  return null;
}

export function FarmBoundariesMap({ farms, selectedId, onSelect }: { farms: Farm[]; selectedId?: string | null; onSelect?: (farmId: string) => void }) {
  const { t } = useTranslation();
  const selected = farms.find((farm) => farm.id === selectedId);
  const others = farms.filter((farm) => farm.id !== selected?.id);
  const data: FeatureCollection<Polygon> = { type: "FeatureCollection", features: others.map((farm) => ({ type: "Feature", id: farm.id, geometry: farm.boundary, properties: { id: farm.id, name: farm.name, gateways: farm.lora_gateway_count, zones: farm.zone_count } })) };
  const label = (farm: { name: string; gateways: number; zones: number }) => `${farm.name} · ${t("common.loraCount", { value: farm.gateways })} · ${t("common.zoneCount", { value: farm.zones })}`;
  const shownKey = farms.map((farm) => farm.id).join(",");
  return <MapContainer center={[36.79, 10.16]} zoom={12} style={{ height: 360, width: "100%" }}>
    <SatelliteMapLayers />
    {/* Keyed: react-leaflet does not redraw a GeoJSON layer when its data changes. */}
    <GeoJSON key={`farms-${shownKey}-${selected?.id ?? ""}`} data={data} style={farmStyle} onEachFeature={(feature, layer) => {
      layer.bindTooltip(label(feature.properties as { name: string; gateways: number; zones: number }));
      layer.on("click", () => onSelect?.(feature.properties?.id as string));
    }} />
    {selected ? <GeoJSON key={`selected-${selected.id}`} data={selected.boundary} style={selectedStyle}>
      <Tooltip permanent direction="top">{label({ name: selected.name, gateways: selected.lora_gateway_count, zones: selected.zone_count })}</Tooltip>
    </GeoJSON> : null}
    <FitFarmBounds farms={farms} selected={selected} trigger={`${shownKey}|${selected?.id ?? ""}`} />
  </MapContainer>;
}
