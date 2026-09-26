import { axiosClient } from "./axiosClient";
import type {
  DashboardSummary,
  Farm,
  InfrastructureSummary,
  PermissionSummary,
} from "../types/operations";

export async function getDashboardSummary(): Promise<DashboardSummary> {
  const { data } = await axiosClient.get<DashboardSummary>("/operations/dashboard");
  return data;
}

export async function getFarms(): Promise<Farm[]> {
  const { data } = await axiosClient.get<Farm[]>("/operations/farms");
  return data;
}

/** System administrator: archived farms included. */
export async function getFarmsIncludingArchived(): Promise<Farm[]> {
  const { data } = await axiosClient.get<Farm[]>("/operations/farms", { params: { include_archived: true } });
  return data;
}

export async function getInfrastructure(): Promise<InfrastructureSummary> {
  const { data } = await axiosClient.get<InfrastructureSummary>("/operations/infrastructure");
  return data;
}

export async function getPermissions(): Promise<PermissionSummary> {
  const { data } = await axiosClient.get<PermissionSummary>("/operations/permissions");
  return data;
}
