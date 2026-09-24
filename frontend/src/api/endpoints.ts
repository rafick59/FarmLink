export const endpoints = {
  auth: {
    login: "/auth/login",
    me: "/auth/me",
  },
  health: "/health",
  users: "/users",
} as const;
