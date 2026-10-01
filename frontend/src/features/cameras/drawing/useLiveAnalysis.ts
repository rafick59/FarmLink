import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { getPassages, streamVision, type SeenObject } from "../../../api/camerasApi";

const FLASH_MS = 1200; // a crossed line blinks this long
const STALE_MS = 2500; // no fresh image for this long: the boxes are cleared
const RETRY_MS = 3000;

export type Flashes = Record<string, "entree" | "sortie">;
export type AnalysisState = "connecting" | "on" | "unavailable";

/**
 * The processor's live analysis of a camera while « Vérifier en direct » is open: what it
 * sees (boxes, track numbers, foot points), the lines just crossed, and today's passages.
 */
export function useLiveAnalysis(farmId: string, cameraId: string, enabled: boolean) {
  const queryClient = useQueryClient();
  const [objects, setObjects] = useState<SeenObject[]>([]);
  const [flashes, setFlashes] = useState<Flashes>({});
  const [state, setState] = useState<AnalysisState>("connecting");
  const [inferenceMs, setInferenceMs] = useState<number | null>(null);
  const lastImage = useRef(0);
  const passages = useQuery({
    queryKey: ["camera-passages", cameraId],
    queryFn: () => getPassages(farmId, cameraId),
    enabled,
    refetchInterval: enabled ? 30_000 : false,
  });

  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    const timers: number[] = [];
    let retry = 0;
    const run = async () => {
      setState("connecting");
      try {
        const started = streamVision(
          farmId,
          cameraId,
          (event) => {
            setState("on");
            if (event.type === "detections") {
              lastImage.current = Date.now();
              setObjects(event.data.objects);
              setInferenceMs(event.data.inference_ms);
              return;
            }
            const { line_id: lineId, direction } = event.data;
            setFlashes((value) => ({ ...value, [lineId]: direction }));
            timers.push(
              window.setTimeout(() => setFlashes((value) => {
                const next = { ...value };
                delete next[lineId];
                return next;
              }), FLASH_MS),
            );
            void queryClient.invalidateQueries({ queryKey: ["camera-passages", cameraId] });
          },
          controller.signal,
          () => setState("on"),
        );
        await started;
      } catch {
        if (controller.signal.aborted) return;
        setState("unavailable");
      }
      if (!controller.signal.aborted) retry = window.setTimeout(() => void run(), RETRY_MS);
    };
    void run();
    const sweep = window.setInterval(() => {
      if (Date.now() - lastImage.current > STALE_MS) setObjects([]);
    }, 1000);
    return () => {
      controller.abort();
      window.clearTimeout(retry);
      window.clearInterval(sweep);
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, [enabled, farmId, cameraId, queryClient]);

  return { objects, flashes, state, inferenceMs, passages };
}
