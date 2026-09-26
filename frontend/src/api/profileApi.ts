import { axiosClient } from "./axiosClient";
import type { User } from "../types/auth";

export async function updateProfile(payload: { full_name?: string; phone?: string }): Promise<User> {
  const { data } = await axiosClient.patch<User>("/me", payload);
  return data;
}

export async function changeOwnPassword(currentPassword: string, newPassword: string): Promise<void> {
  await axiosClient.post("/me/password", {
    current_password: currentPassword,
    new_password: newPassword,
  });
}
