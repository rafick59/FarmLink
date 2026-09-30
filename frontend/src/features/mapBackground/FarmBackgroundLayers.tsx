import type { Feature, Polygon as GeoJsonPolygon } from "geojson";
import { useState } from "react";
import { GeoJSON } from "react-leaflet";

import { SatelliteMapLayers } from "../../components/map/SatelliteMapLayers";
import { zonePathStyle } from "../../theme/mapStyles";
import type { FarmZone } from "../../types/operations";
import type { Corners } from "./calibration";
import { CornerHandles, Loupe, WarpedImage, type Dragging } from "./MapBackgroundLayer";
import type { MapBackground } from "./types";
import type { FarmBackgroundState } from "./useFarmBackground";

/** Draws whatever sits under the farm map (see MapBackground). */
export function MapBackgroundView({ background }: { background: MapBackground }) {
  if (background.type === "image") {
    return <WarpedImage url={background.url} width={background.width} height={background.height} corners={background.corners} opacity={background.opacity} />;
  }
  return null; // « tiles »: not built yet (pre-cut tiles served by nginx, later)
}

function zoneFeature(zone: FarmZone): Feature<GeoJsonPolygon> {
  return { type: "Feature", properties: { name: zone.name }, geometry: zone.boundary };
}

/** Inside the farm map: the background image, and its 4 handles while it is being set. */
export function FarmBackgroundLayers({ state, zones }: { state: FarmBackgroundState; zones: FarmZone[] }) {
  const [dragging, setDragging] = useState<Dragging>(null);
  const background = state.background;
  if (!background || (!state.visible && !state.editing)) return null;
  return (
    <>
      <MapBackgroundView background={background} />
      {state.editing && state.corners ? (
        <>
          <CornerHandles corners={state.corners} onChange={(corners: Corners) => state.setCorners(corners)} onDragging={setDragging} />
          <Loupe dragging={dragging}>
            <SatelliteMapLayers />
            <MapBackgroundView background={background} />
            {zones.map((zone, index) => (
              <GeoJSON key={zone.id} data={zoneFeature(zone)} style={zonePathStyle(index)} />
            ))}
          </Loupe>
        </>
      ) : null}
    </>
  );
}
