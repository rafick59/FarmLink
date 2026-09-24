import { TileLayer } from "react-leaflet";

export function SatelliteMapLayers() {
  const offlineTile = "/offline-map-tile.svg";
  return <>
    <TileLayer attribution="Tiles © Esri · offline fallback by FarmPulse" errorTileUrl={offlineTile} url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" />
    <TileLayer attribution="Labels © Esri" errorTileUrl={offlineTile} url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}" />
  </>;
}
