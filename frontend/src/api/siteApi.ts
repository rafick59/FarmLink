import { axiosClient } from "./axiosClient";

export type FarmSiteStatus = {
  deployment_role: "farm" | "cloud";
  configured: boolean;
  farm_id: string | null;
  farm_name: string | null;
  cloud_configured: boolean;
};

export async function getFarmSiteStatus(): Promise<FarmSiteStatus> {
  const { data } = await axiosClient.get<FarmSiteStatus>("/site");
  return data;
}

export async function setFarmSite(farmId: string): Promise<FarmSiteStatus> {
  const { data } = await axiosClient.put<FarmSiteStatus>("/site", { farm_id: farmId });
  return data;
}
