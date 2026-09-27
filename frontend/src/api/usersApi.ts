import { axiosClient } from "./axiosClient";
import type { ListedUser, User } from "../types/auth";

export type UserCreatePayload = {
  email: string;
  full_name: string;
  phone?: string | null;
  password: string;
  role_names: string[];
};

export async function getUsers(): Promise<ListedUser[]> {
  const { data } = await axiosClient.get<ListedUser[]>("/users");
  return data;
}

export async function createUser(payload: UserCreatePayload): Promise<User> {
  const { data } = await axiosClient.post<User>("/users", payload);
  return data;
}

export async function changeUserPassword(userId: string, password: string): Promise<void> {
  await axiosClient.patch(`/users/${userId}/password`, { password });
}

export async function deleteUser(userId: string): Promise<void> {
  await axiosClient.delete(`/users/${userId}`);
}

export async function updateUser(
  userId: string,
  payload: { full_name?: string; email?: string; phone?: string; is_active?: boolean },
): Promise<User> {
  const { data } = await axiosClient.patch<User>(`/users/${userId}`, payload);
  return data;
}
