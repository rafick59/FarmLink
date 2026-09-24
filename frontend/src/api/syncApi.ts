import { axiosClient } from "./axiosClient";

export type SyncStatus = {
  deployment_role: "farm" | "cloud";
  site_id: string;
  cloud_configured: boolean;
  pending_events: number;
  failed_attempts: number;
  last_synced_at: string | null;
};

export async function getSyncStatus(): Promise<SyncStatus> {
  const { data } = await axiosClient.get<SyncStatus>("/sync/status");
  return data;
}
