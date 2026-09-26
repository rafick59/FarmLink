import type { PropsWithChildren } from "react";
import { Navigate, useLocation } from "react-router-dom";

import { canVisit, homePath } from "../features/authentication/access";
import { useAuthStore } from "../store/authStore";

export function ProtectedRoute({ children }: PropsWithChildren) {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated());
  const user = useAuthStore((state) => state.user);
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  // A page outside the account's space (e.g. « Infrastructure » for a veterinarian).
  if (!canVisit(user, location.pathname)) {
    return <Navigate to={homePath(user)} replace />;
  }

  return children;
}
