import { axiosClient } from "./axiosClient";
import type { User } from "../types/auth";

export async function updateProfile(payload: { full_name?: string; phone?: string }): Promise<User> {
  const { data } = await axiosClient.patch<User>("/me", payload);
  return data;
}

/** Same limit as the server (AVATAR_MAX_MB): a bigger photo is refused before sending it. */
export const AVATAR_MAX_MB = 12;

/** The square chosen in the crop dialog (JPEG or PNG). */
export async function uploadAvatar(photo: Blob): Promise<User> {
  const form = new FormData();
  form.append("file", photo, photo.type === "image/png" ? "photo.png" : "photo.jpg");
  const { data } = await axiosClient.post<User>("/me/avatar", form);
  return data;
}

export async function deleteAvatar(): Promise<User> {
  const { data } = await axiosClient.delete<User>("/me/avatar");
  return data;
}

/** The photo itself, fetched with the session (an <img> cannot send it). */
export async function fetchAvatar(url: string): Promise<Blob> {
  return (await axiosClient.get<Blob>(url, { responseType: "blob" })).data;
}

export async function changeOwnPassword(currentPassword: string, newPassword: string): Promise<void> {
  await axiosClient.post("/me/password", {
    current_password: currentPassword,
    new_password: newPassword,
  });
}
