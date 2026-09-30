import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";

import {
  fetchBackgroundImage,
  getActiveBackground,
  restoreBackground,
  saveCalibration,
  uploadBackground,
  type MapBackgroundImage,
} from "../../api/mapBackgroundApi";
import { boundsOf, calibrationOf, cornersOf, initialCorners, type Corners } from "./calibration";
import type { Point } from "./homography";
import type { MapBackground } from "./types";

const DEFAULT_OPACITY = 0.85;

/**
 * Everything about the farm's background image: the current version, its picture (fetched
 * with the session), and the setting being edited (4 corners + opacity).
 */
export function useFarmBackground(farmId: string, farmRing: Point[]) {
  const queryClient = useQueryClient();
  const key = ["map-background", farmId];
  const active = useQuery({ queryKey: key, queryFn: () => getActiveBackground(farmId), enabled: Boolean(farmId) });
  const image = active.data ?? null;
  const picture = useQuery({
    queryKey: ["map-background-file", image?.url],
    queryFn: () => fetchBackgroundImage(image?.url ?? ""),
    enabled: Boolean(image),
    staleTime: Infinity, // the address changes with the content
  });
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!picture.data) {
      setObjectUrl(null);
      return undefined;
    }
    const url = URL.createObjectURL(picture.data);
    setObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [picture.data]);

  const [visible, setVisible] = useState(true);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Corners | null>(null);
  const [opacity, setOpacity] = useState(DEFAULT_OPACITY);
  const [progress, setProgress] = useState<number | null>(null);

  const farmBounds = useMemo(() => boundsOf(farmRing), [farmRing]);
  const savedCorners = useMemo(
    () => (image?.calibration ? cornersOf(image.calibration, image.width, image.height) : null),
    [image],
  );
  const firstGuess = (target: MapBackgroundImage) => initialCorners(target.width, target.height, farmBounds, target.exif_gps);

  const startEditing = (target: MapBackgroundImage | null = image) => {
    if (!target) return;
    setDraft(target.calibration ? cornersOf(target.calibration, target.width, target.height) : firstGuess(target));
    setOpacity(target.calibration?.opacity ?? DEFAULT_OPACITY);
    setVisible(true);
    setEditing(true);
  };
  const cancel = () => {
    setEditing(false);
    setDraft(null);
  };

  const refresh = (fresh: MapBackgroundImage) => {
    queryClient.setQueryData(key, fresh);
    void queryClient.invalidateQueries({ queryKey: ["map-background-versions", farmId] });
  };
  const upload = useMutation({
    mutationFn: (file: File) => uploadBackground(farmId, file, setProgress),
    onSuccess: (fresh) => {
      refresh(fresh);
      startEditing(fresh); // a new image is set on the map right away
    },
    onSettled: () => setProgress(null),
  });
  const save = useMutation({
    mutationFn: () => {
      if (!image || !draft) throw new Error("nothing to save");
      return saveCalibration(farmId, image.id, calibrationOf(draft, image.width, image.height, opacity));
    },
    onSuccess: (fresh) => {
      refresh(fresh);
      setEditing(false);
      setDraft(null);
    },
  });
  const restore = useMutation({
    mutationFn: (backgroundId: string) => restoreBackground(farmId, backgroundId),
    onSuccess: (fresh) => {
      cancel();
      refresh(fresh);
    },
  });

  const corners = editing ? draft : savedCorners;
  const background: MapBackground | null =
    image && objectUrl && corners
      ? { type: "image", url: objectUrl, width: image.width, height: image.height, corners, opacity: editing ? opacity : image.calibration?.opacity ?? DEFAULT_OPACITY }
      : null;

  return {
    active,
    image,
    background,
    loadingPicture: picture.isLoading,
    visible,
    setVisible,
    editing,
    startEditing,
    cancel,
    corners,
    setCorners: setDraft,
    opacity,
    setOpacity,
    upload,
    progress,
    save,
    restore,
  };
}

export type FarmBackgroundState = ReturnType<typeof useFarmBackground>;
