import { axiosClient } from "./axiosClient";
import type { LoginPayload, LoginResult, TokenPair, User } from "../types/auth";

export async function login(payload: LoginPayload): Promise<LoginResult> {
  const body = new URLSearchParams();
  body.set("username", payload.email);
  body.set("password", payload.password);

  const tokenResponse = await axiosClient.post<TokenPair>("/auth/login", body, {
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
  });

  const userResponse = await axiosClient.get<User>("/auth/me", {
    headers: { Authorization: `Bearer ${tokenResponse.data.access_token}` },
  });

  return { tokens: tokenResponse.data, user: userResponse.data };
}
