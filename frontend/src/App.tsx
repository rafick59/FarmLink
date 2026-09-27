import { Navigate, Route, Routes } from "react-router-dom";

import { LoginPage } from "./features/authentication/LoginPage";
import { InternalLayout } from "./layouts/InternalLayout";
import { InvitationPage } from "./pages/InvitationPage";
import { DashboardPage } from "./pages/DashboardPage";
import { AlertsPage } from "./pages/AlertsPage";
import { AnimalsPage } from "./pages/AnimalsPage";
import { AnimalDetailPage } from "./pages/AnimalDetailPage";
import { BirthPage } from "./pages/BirthPage";
import { CalendarPage } from "./pages/CalendarPage";
import { TasksPage } from "./pages/TasksPage";
import { ActsPage } from "./pages/ActsPage";
import { RecordsPage } from "./pages/RecordsPage";
import { FarmDetailPage } from "./pages/FarmDetailPage";
import { ProfilePage } from "./pages/ProfilePage";
import { FarmCreatePage } from "./pages/FarmCreatePage";
import { OperationsSectionPage } from "./pages/OperationsSectionPage";
import { UserManagementPage } from "./pages/UserManagementPage";
import { homePath } from "./features/authentication/access";
import { ProtectedRoute } from "./routes/ProtectedRoute";
import { useAuthStore } from "./store/authStore";

export default function App() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated());
  const user = useAuthStore((state) => state.user);

  return (
    <Routes>
      <Route
        path="/"
        element={<Navigate to={isAuthenticated ? homePath(user) : "/login"} replace />}
      />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/invitation/:code" element={<InvitationPage />} />
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <InternalLayout>
              <DashboardPage />
            </InternalLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/farms"
        element={
          <ProtectedRoute>
            <InternalLayout>
              <OperationsSectionPage section="farms" />
            </InternalLayout>
          </ProtectedRoute>
        }
      />
      <Route path="/animals" element={<Navigate to="/records" replace />} />
      <Route
        path="/records/animals/new"
        element={
          <ProtectedRoute>
            <InternalLayout>
              <AnimalsPage />
            </InternalLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/animals/births/new"
        element={
          <ProtectedRoute>
            <InternalLayout>
              <BirthPage />
            </InternalLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/animals/:animalId"
        element={
          <ProtectedRoute>
            <InternalLayout>
              <AnimalDetailPage />
            </InternalLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/records"
        element={
          <ProtectedRoute>
            <InternalLayout>
              <RecordsPage />
            </InternalLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/farms/new"
        element={
          <ProtectedRoute>
            <InternalLayout>
              <FarmCreatePage />
            </InternalLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/farms/:farmId"
        element={
          <ProtectedRoute>
            <InternalLayout>
              <FarmDetailPage />
            </InternalLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/infrastructure"
        element={
          <ProtectedRoute>
            <InternalLayout>
              <OperationsSectionPage section="infrastructure" />
            </InternalLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/users"
        element={
          <ProtectedRoute>
            <InternalLayout>
              <UserManagementPage />
            </InternalLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/alerts"
        element={
          <ProtectedRoute>
            <InternalLayout>
              <AlertsPage />
            </InternalLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/acts"
        element={
          <ProtectedRoute>
            <InternalLayout>
              <ActsPage />
            </InternalLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/tasks"
        element={
          <ProtectedRoute>
            <InternalLayout>
              <TasksPage />
            </InternalLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/calendar"
        element={
          <ProtectedRoute>
            <InternalLayout>
              <CalendarPage />
            </InternalLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/profile"
        element={
          <ProtectedRoute>
            <InternalLayout>
              <ProfilePage />
            </InternalLayout>
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
