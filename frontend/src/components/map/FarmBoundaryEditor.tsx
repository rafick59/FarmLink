import { divIcon } from "leaflet";
import { Fragment, useEffect, useRef } from "react";
import { CircleMarker, MapContainer, Marker, Polygon, useMap, useMapEvents } from "react-leaflet";

import { farmPathStyle, zonePathStyle } from "../../theme/mapStyles";
import { SatelliteMapLayers } from "./SatelliteMapLayers";
import "./FarmBoundaryEditor.css";

const defaultCenter: [number, number] = [36.79, 10.16];
const pointStyle = { color: "#d97706", fillColor: "#f6c66d", fillOpacity: 1 };
const vertexIcon = divIcon({ className: "farm-map-vertex", html: "<span></span>", iconSize: [18, 18], iconAnchor: [9, 9] });
const midpointIcon = divIcon({ className: "farm-map-midpoint", html: "<span>+</span>", iconSize: [18, 18], iconAnchor: [9, 9] });
const loraIcon = divIcon({ className: "farm-map-lora", html: "<span>⌁</span>", iconSize: [30, 30], iconAnchor: [15, 15] });

export type FarmDraftZone = {
  id: string;
  name: string;
  points: [number, number][];
};

export type FarmDraftGateway = {
  id: string;
  name: string;
  hardwareId: string;
  networkAddress: string;
  frequencyBand: "EU868" | "US915" | "AS923" | "OTHER";
  firmwareVersion: string;
  ipAddress: string;
  position?: [number, number];
};

function PointCollector({ enabled, onPoint }: { enabled: boolean; onPoint: (point: [number, number]) => void }) {
  useMapEvents({ click: (event) => {
    if (enabled) onPoint([event.latlng.lng, event.latlng.lat]);
  } });
  return null;
}

function RecenterOnLocationSelection({ center }: { center?: [number, number] }) {
  const map = useMap();
  const previousCenter = useRef<string>();
  useEffect(() => {
    if (!center) return;
    const centerKey = `${center[0]},${center[1]}`;
    if (centerKey === previousCenter.current) return;
    previousCenter.current = centerKey;
    map.setView(center, Math.max(map.getZoom(), 15));
  }, [center, map]);
  return null;
}

function positions(points: [number, number][]): [number, number][] {
  return points.map(([longitude, latitude]) => [latitude, longitude]);
}

function DraggableVertices({ points, onChange }: { points: [number, number][]; onChange: (points: [number, number][]) => void }) {
  return <>{points.map((point, index) => <Marker key={`vertex-${index}`} position={[point[1], point[0]]} draggable icon={vertexIcon} eventHandlers={{ dragend: (event) => { const moved = event.target.getLatLng(); onChange(points.map((candidate, candidateIndex) => candidateIndex === index ? [moved.lng, moved.lat] : candidate)); } }} />)}</>;
}

function MidpointHandles({ points, onChange }: { points: [number, number][]; onChange: (points: [number, number][]) => void }) {
  if (points.length < 2) return null;
  const edgeCount = points.length >= 3 ? points.length : points.length - 1;
  return <>{Array.from({ length: edgeCount }, (_, index) => {
    const nextIndex = (index + 1) % points.length;
    const midpoint: [number, number] = [
      (points[index][0] + points[nextIndex][0]) / 2,
      (points[index][1] + points[nextIndex][1]) / 2,
    ];
    return <Marker
      key={`midpoint-${index}-${nextIndex}`}
      position={[midpoint[1], midpoint[0]]}
      icon={midpointIcon}
      bubblingMouseEvents={false}
      eventHandlers={{ click: () => {
        const updated = [...points];
        updated.splice(nextIndex, 0, midpoint);
        onChange(updated);
      } }}
    />;
  })}</>;
}

export function FarmBoundaryEditor({ farmPoints, zones, gateways, activeTarget, drawingTarget, center, onFarmPointsChange, onZonePointsChange, onGatewayPositionChange }: {
  farmPoints: [number, number][];
  zones: FarmDraftZone[];
  gateways: FarmDraftGateway[];
  activeTarget: "farm" | string;
  drawingTarget: "farm" | string | null;
  center?: [number, number];
  onFarmPointsChange: (points: [number, number][]) => void;
  onZonePointsChange: (zoneId: string, points: [number, number][]) => void;
  onGatewayPositionChange: (gatewayId: string, point: [number, number]) => void;
}) {
  const initialCenter = center ?? defaultCenter;
  const farmPositions = positions(farmPoints);
  const activeZone = zones.find((zone) => zone.id === activeTarget);
  const activeGatewayId = activeTarget.startsWith("gateway:") ? activeTarget.slice(8) : undefined;

  const addPoint = (point: [number, number]) => {
    if (activeTarget === "farm") { onFarmPointsChange([...farmPoints, point]); return; }
    if (activeGatewayId) { onGatewayPositionChange(activeGatewayId, point); return; }
    if (activeZone) onZonePointsChange(activeZone.id, [...activeZone.points, point]);
  };

  return <MapContainer center={initialCenter} zoom={13} style={{ height: 470, width: "100%" }}>
    <SatelliteMapLayers />
    <RecenterOnLocationSelection center={center} />
    <PointCollector enabled={drawingTarget !== null || Boolean(activeGatewayId)} onPoint={addPoint} />
    {farmPositions.map((position, index) => <CircleMarker key={`farm-${position[0]}-${position[1]}-${index}`} center={position} radius={activeTarget === "farm" ? 6 : 3} pathOptions={pointStyle} />)}
    {farmPositions.length >= 3 ? <Polygon positions={farmPositions} pathOptions={farmPathStyle} /> : null}
    {activeTarget === "farm" ? <><DraggableVertices points={farmPoints} onChange={onFarmPointsChange} /><MidpointHandles points={farmPoints} onChange={onFarmPointsChange} /></> : null}
    {zones.map((zone, index) => {
      const zonePositions = positions(zone.points);
      return <Fragment key={zone.id}>
        {zonePositions.length >= 3 ? <Polygon positions={zonePositions} pathOptions={zonePathStyle(index, activeTarget === zone.id)} /> : null}
        {activeTarget === zone.id ? <><DraggableVertices points={zone.points} onChange={(points) => onZonePointsChange(zone.id, points)} /><MidpointHandles points={zone.points} onChange={(points) => onZonePointsChange(zone.id, points)} /></> : null}
      </Fragment>;
    })}
    {gateways.map((gateway) => gateway.position ? <Marker key={gateway.id} position={[gateway.position[1], gateway.position[0]]} icon={loraIcon} draggable={activeTarget === `gateway:${gateway.id}`} eventHandlers={{ dragend: (event) => { const moved = event.target.getLatLng(); onGatewayPositionChange(gateway.id, [moved.lng, moved.lat]); } }} /> : null)}
  </MapContainer>;
}
