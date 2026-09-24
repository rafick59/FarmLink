import axios, { type InternalAxiosRequestConfig } from "axios";

import { useAuthStore } from "../store/authStore";
import type { TokenPair } from "../types/auth";

type RetriableRequestConfig = InternalAxiosRequestConfig & { _retriedAfterRefresh?: boolean };

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000/api/v1";

export const axiosClient = axios.create({
  baseURL: apiBaseUrl,
});

const refreshClient = axios.create({ baseURL: apiBaseUrl });
let pendingRefresh: Promise<string> | null = null;

async function refreshAccessToken(): Promise<string> {
  const { refreshToken, user, setSession } = useAuthStore.getState();
  if (!refreshToken || !user) {
    throw new Error("No active session to refresh");
  }

  const { data } = await refreshClient.post<TokenPair>("/auth/refresh", {
    refresh_token: refreshToken,
  });
  setSession(data, user);
  return data.access_token;
}

axiosClient.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

axiosClient.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (!axios.isAxiosError(error)) {
      return Promise.reject(error);
    }

    const request = error.config as RetriableRequestConfig | undefined;
    const isAuthenticationRequest = request?.url?.startsWith("/auth/");
    if (error.response?.status !== 401 || !request || request._retriedAfterRefresh || isAuthenticationRequest) {
      return Promise.reject(error);
    }

    request._retriedAfterRefresh = true;
    try {
      pendingRefresh ??= refreshAccessToken().finally(() => {
        pendingRefresh = null;
      });
      const accessToken = await pendingRefresh;
      request.headers.Authorization = `Bearer ${accessToken}`;
      return axiosClient(request);
    } catch (refreshError) {
      useAuthStore.getState().clearSession();
      return Promise.reject(refreshError);
    }
  },
);
