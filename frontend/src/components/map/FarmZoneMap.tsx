import { divIcon } from "leaflet";
import { useEffect, useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";
import { GeoJSON, LayerGroup, LayersControl, MapContainer, Marker, Polygon, Popup, Tooltip, useMap, useMapEvents } from "react-leaflet";
import type { Feature, Polygon as GeoJsonPolygon } from "geojson";

import type { Camera } from "../../api/camerasApi";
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

const cameraIcons = new Map<string, ReturnType<typeof divIcon>>();
/** The camera's icon, coloured by its state (the popup also gives the state in words). */
function cameraIcon(status: string, selected: boolean) {
  const key = `${status}-${selected}`;
  if (!cameraIcons.has(key)) {
    cameraIcons.set(key, divIcon({
      className: `farm-map-camera farm-map-camera--${status}${selected ? " farm-map-camera--selected" : ""}`,
      html: "<span aria-hidden=\"true\"><svg viewBox=\"0 0 24 24\"><path d=\"M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z\"/></svg></span>",
      iconSize: [30, 30],
      iconAnchor: [15, 15],
    }));
  }
  return cameraIcons.get(key)!;
}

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

export function FarmZoneMap({ farm, zones, draftPoints, editable, drawing, onDraftPointsChange, children, cameras, placingCamera, onCameraPlaced, selectedCameraId, camerasLink }: {
  farm: FarmTopology;
  zones: FarmZone[];
  draftPoints: [number, number][];
  editable: boolean;
  drawing: boolean;
  onDraftPointsChange: (points: [number, number][]) => void;
  /** Extra layers (the farm's background image and its setting handles). */
  children?: ReactNode;
  /** The farm's cameras (camera service): the placed ones on the map, and each zone's list. */
  cameras?: Camera[];
  /** A camera being placed: the next touch on the map is its position. */
  placingCamera?: boolean;
  onCameraPlaced?: (point: [number, number]) => void;
  selectedCameraId?: string | null;
  /** Where « open the cameras » leads. */
  camerasLink?: string;
}) {
  const { t } = useTranslation();
  const { formatDateTime, enumLabel } = useFormatters();
  const draftPositions = draftPoints.map(([longitude, latitude]) => [latitude, longitude] as [number, number]);
  return <MapContainer center={geometryToPositions(farm.boundary)[0]} zoom={14} style={{ height: mapHeight, width: "100%" }}>
    <SatelliteMapLayers />
    {children}
    <FitBoundary boundary={farm.boundary} />
    <GeoJSON data={feature(farm.boundary, farm.name)} style={farmPathStyle} />
    {zones.map((zone, index) => {
      const watching = (cameras ?? []).filter((camera) => camera.zone_id === zone.id);
      return <GeoJSON key={zone.id} data={feature(zone.boundary, zone.name)} style={zonePathStyle(index)} onEachFeature={(_, layer) => layer.bindTooltip(`${zone.name} · ${enumLabel("zoneType", zone.zone_type)}`)}>
        {/* A touch on a zone: its cameras (not while drawing or placing a camera). */}
        {cameras && !drawing && !placingCamera ? <Popup>
          <strong>{zone.name}</strong> · {enumLabel("zoneType", zone.zone_type)}
          <br />
          {watching.length === 0 ? t("cameras.map.zoneNoCamera") : <>{t("cameras.map.zoneCameras")} :<ul style={{ margin: "4px 0", paddingInlineStart: 18 }}>{watching.map((camera) => <li key={camera.id}>{camera.nom} · {t(`cameras.status.${camera.statut}`)}{camera.placement ? "" : ` · ${t("cameras.map.notPlaced")}`}</li>)}</ul></>}
          {camerasLink ? <RouterLink to={camerasLink}>{t("cameras.map.open")}</RouterLink> : null}
        </Popup> : null}
      </GeoJSON>;
    })}
    {cameras ? <LayersControl position="topright">
      <LayersControl.Overlay checked name={t("cameras.map.layer")}>
        <LayerGroup>
          {cameras.filter((camera) => camera.placement).map((camera) => {
            const [longitude, latitude] = camera.placement!.position.coordinates;
            const zone = zones.find((candidate) => candidate.id === camera.zone_id);
            return <Marker key={camera.id} position={[latitude, longitude]} icon={cameraIcon(camera.statut, camera.id === selectedCameraId)} title={camera.nom} zIndexOffset={1000}>
              <Tooltip direction="top" offset={[0, -16]}>{camera.nom}</Tooltip>
              {placingCamera ? null : <Popup>
                <strong>{camera.nom}</strong>
                <br />
                {t(`cameras.status.${camera.statut}`)}
                <br />
                {zone ? t("cameras.zoneLabel", { name: zone.name }) : t("cameras.noZone")}
                {camera.emplacement ? <><br />{camera.emplacement}</> : null}
                {camerasLink ? <><br /><RouterLink to={camerasLink}>{t("cameras.map.open")}</RouterLink></> : null}
              </Popup>}
            </Marker>;
          })}
        </LayerGroup>
      </LayersControl.Overlay>
    </LayersControl> : null}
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
    <PointCollector enabled={editable && drawing && !placingCamera} onPoint={(point) => onDraftPointsChange([...draftPoints, point])} />
    <PointCollector enabled={Boolean(placingCamera && onCameraPlaced)} onPoint={(point) => onCameraPlaced?.(point)} />
  </MapContainer>;
}
