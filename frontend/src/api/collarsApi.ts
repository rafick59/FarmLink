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

/** A collar of the farm, as the Infrastructure page shows it. */
export type FarmCollar = {
  id: string;
  identifier: string;
  is_active: boolean;
  online: boolean; // a report in the last 45 minutes
  last_seen_at: string | null;
  battery_percent: number | null;
  animal_id: string | null;
  animal_label: string | null;
  zone_id: string | null;
  zone_name: string | null;
  sector_id: string | null;
};

export async function getFarmCollars(farmId: string): Promise<FarmCollar[]> {
  return (await axiosClient.get<FarmCollar[]>(`/farms/${farmId}/collars`)).data;
}

/** Administrator only: a switched-off collar's messages are refused. */
export async function setCollarActive(farmId: string, collarId: string, isActive: boolean): Promise<FarmCollar> {
  return (await axiosClient.patch<FarmCollar>(`/farms/${farmId}/collars/${collarId}`, { is_active: isActive })).data;
}
