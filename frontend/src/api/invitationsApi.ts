import { axiosClient } from "./axiosClient";
import type { TokenPair } from "../types/auth";

export type InvitableRole = "FARM_MANAGER" | "FARM_WORKER" | "VETERINARIAN" | "READ_ONLY";

export type InvitationCreated = {
  id: string;
  farm_id: string;
  role_name: string;
  code: string;
  accept_path: string;
  expires_at: string;
};

export type InvitationPending = {
  id: string;
  role_name: string;
  expires_at: string;
  created_at: string;
};

export type InvitationPreview = {
  farm_id: string;
  farm_name: string;
  role_name: string;
  expires_at: string;
};

export type InvitationAccepted = {
  farm_id: string;
  farm_name: string;
  role_name: string;
  tokens: TokenPair | null;
};

export async function createInvitation(farmId: string, roleName: InvitableRole): Promise<InvitationCreated> {
  const { data } = await axiosClient.post<InvitationCreated>(`/farms/${farmId}/invitations`, {
    role_name: roleName,
  });
  return data;
}

export async function getPendingInvitations(farmId: string): Promise<InvitationPending[]> {
  const { data } = await axiosClient.get<InvitationPending[]>(`/farms/${farmId}/invitations`);
  return data;
}

export async function revokeInvitation(farmId: string, invitationId: string): Promise<void> {
  await axiosClient.delete(`/farms/${farmId}/invitations/${invitationId}`);
}

export async function previewInvitation(code: string): Promise<InvitationPreview> {
  const { data } = await axiosClient.get<InvitationPreview>(`/invitations/${encodeURIComponent(code)}`);
  return data;
}

/** Signed in: joins the farm. Otherwise the account details create the account first. */
export async function acceptInvitation(
  code: string,
  account?: { full_name: string; email: string; password: string; phone?: string },
): Promise<InvitationAccepted> {
  const { data } = await axiosClient.post<InvitationAccepted>(
    `/invitations/${encodeURIComponent(code)}/accept`,
    account ?? {},
  );
  return data;
}
