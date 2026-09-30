import { divIcon } from "leaflet";
import { useEffect, useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { GeoJSON, MapContainer, Marker, Polygon, Tooltip, useMap, useMapEvents } from "react-leaflet";
import type { Feature, Polygon as GeoJsonPolygon } from "geojson";

import { useFormatters } from "../../i18n/format";
import { draftPathStyle, farmPathStyle, zonePathStyle } from "../../theme/mapStyles";
import type { FarmTopology, FarmZone, PolygonGeometry } from "../../types/operations";
import { SatelliteMapLayers } from "./SatelliteMapLayers";
import "./FarmBoundaryEditor.css";

const mapHeight = 430;
const vertexIcon = divIcon({ className: "farm-map-vertex", html: "<span></span>", iconSize: [18, 18], iconAnchor: [9, 9] });
const gatewayIcon = divIcon({
  className: "farm-map-lora",
  html: "<span aria-hidden=\"true\">⌁</span>",
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

function geometryToPositions(boundary: PolygonGeometry): [number, number][] { return boundary.coordinates[0].map(([longitude, latitude]) => [latitude, longitude]); }

function FitBoundary({ boundary }: { boundary: PolygonGeometry }) {
  const map = useMap();
  const positions = useMemo(() => geometryToPositions(boundary), [boundary]);
  useEffect(() => { map.fitBounds(positions, { padding: [28, 28] }); }, [map, positions]);
  return null;
}

function PointCollector({ enabled, onPoint }: { enabled: boolean; onPoint: (point: [number, number]) => void }) {
  useMapEvents({ click(event) { if (enabled) onPoint([event.latlng.lng, event.latlng.lat]); } });
  return null;
}

function DraftVertices({ points, onChange }: { points: [number, number][]; onChange: (points: [number, number][]) => void }) {
  return <>{points.map((point, index) => <Marker key={`draft-vertex-${index}`} position={[point[1], point[0]]} draggable icon={vertexIcon} eventHandlers={{ dragend: (event) => { const moved = event.target.getLatLng(); onChange(points.map((candidate, candidateIndex) => candidateIndex === index ? [moved.lng, moved.lat] : candidate)); } }} />)}</>;
}

function feature(geometry: PolygonGeometry, name: string): Feature<GeoJsonPolygon> { return { type: "Feature", properties: { name }, geometry }; }

export function FarmZoneMap({ farm, zones, draftPoints, editable, drawing, onDraftPointsChange, children }: {
  farm: FarmTopology;
  zones: FarmZone[];
  draftPoints: [number, number][];
  editable: boolean;
  drawing: boolean;
  onDraftPointsChange: (points: [number, number][]) => void;
  /** Extra layers (the farm's background image and its setting handles). */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const { formatDateTime, enumLabel } = useFormatters();
  const draftPositions = draftPoints.map(([longitude, latitude]) => [latitude, longitude] as [number, number]);
  return <MapContainer center={geometryToPositions(farm.boundary)[0]} zoom={14} style={{ height: mapHeight, width: "100%" }}>
    <SatelliteMapLayers />
    {children}
    <FitBoundary boundary={farm.boundary} />
    <GeoJSON data={feature(farm.boundary, farm.name)} style={farmPathStyle} />
    {zones.map((zone, index) => <GeoJSON key={zone.id} data={feature(zone.boundary, zone.name)} style={zonePathStyle(index)} onEachFeature={(_, layer) => layer.bindTooltip(`${zone.name} · ${enumLabel("zoneType", zone.zone_type)}`)} />)}
    {farm.lora_gateways.filter((gateway) => gateway.latitude != null && gateway.longitude != null).map((gateway) => (
      <Marker
        key={gateway.id}
        position={[gateway.latitude as number, gateway.longitude as number]}
        icon={gatewayIcon}
        title={gateway.name}
        zIndexOffset={900}
      >
        <Tooltip direction="top" offset={[0, -15]} opacity={1}>
          <strong>{gateway.name}</strong>
          <br />
          {t("common.gatewayId", { value: gateway.hardware_id })}
          <br />
          {t("common.mqttClient", { value: gateway.network_address ?? t("common.notSet") })}
          <br />
          {t("map.radio", { value: gateway.frequency_band })}
          <br />
          {t("map.status", { value: enumLabel("deviceStatus", gateway.status) })}
          <br />
          {t("map.position", { lat: (gateway.latitude as number).toFixed(5), lon: (gateway.longitude as number).toFixed(5) })}
          {gateway.last_seen_at ? <><br />{t("map.lastSeen", { date: formatDateTime(gateway.last_seen_at) })}</> : null}
        </Tooltip>
      </Marker>
    ))}
    {draftPositions.length >= 3 ? <Polygon positions={draftPositions} pathOptions={draftPathStyle} /> : null}
    {editable && drawing ? <DraftVertices points={draftPoints} onChange={onDraftPointsChange} /> : null}
    <PointCollector enabled={editable && drawing} onPoint={(point) => onDraftPointsChange([...draftPoints, point])} />
  </MapContainer>;
}
