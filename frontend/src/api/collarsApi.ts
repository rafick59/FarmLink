import { axiosClient } from "./axiosClient";

export type CurvePeriod = "24h" | "7d";

export type CurvePoint = {
  at: string;
  activity: number; // steps in the interval
  rest: number; // minutes lying
  rumination: number | null; // minutes ruminating; null when not measured
};

export type AnimalCurves = {
  animal_id: string;
  label: string;
  collar: string | null;
  last_report_at: string | null;
  battery_mv: number | null;
  points: CurvePoint[];
};

export type CollarAlert = {
  id: string;
  animal_id: string | null;
  label: string | null;
  alert_type: string;
  severity: string;
  status: string;
  title: string;
  message: string | null;
  occurred_at: string;
};

export type HerdCurves = {
  period: CurvePeriod;
  bucket_minutes: number;
  since: string;
  until: string;
  animals: AnimalCurves[];
  alerts: CollarAlert[];
};

/** Activity, rest and rumination of every cow of the farm, and the open collar alerts. */
export async function getHerdCollarCurves(farmId: string, period: CurvePeriod): Promise<HerdCurves> {
  const { data } = await axiosClient.get<HerdCurves>(`/farms/${farmId}/herd/collar-curves`, {
    params: { period },
  });
  return data;
}
