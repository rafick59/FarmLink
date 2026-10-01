import { Navigate, Route, Routes, useParams } from "react-router-dom";

import { LoginPage } from "./features/authentication/LoginPage";
import { InternalLayout } from "./layouts/InternalLayout";
import { InvitationPage } from "./pages/InvitationPage";
import { DashboardPage } from "./pages/DashboardPage";
import { AlertsPage } from "./pages/AlertsPage";
import { BirthPage } from "./pages/BirthPage";
import { CalendarPage } from "./pages/CalendarPage";
import { CamerasPage } from "./pages/CamerasPage";
import { TasksPage } from "./pages/TasksPage";
import { ActsPage } from "./pages/ActsPage";
import { RecordsPage } from "./pages/RecordsPage";
import { FarmDetailPage } from "./pages/FarmDetailPage";
import { ProfilePage } from "./pages/ProfilePage";
import { FarmCreatePage } from "./pages/FarmCreatePage";
import { EventsPage } from "./pages/EventsPage";
import { FarmEditPage } from "./pages/FarmEditPage";
import { OperationsSectionPage } from "./pages/OperationsSectionPage";
import { UserManagementPage } from "./pages/UserManagementPage";
import { homePath } from "./features/authentication/access";
import { ProtectedRoute } from "./routes/ProtectedRoute";
import { useAuthStore } from "./store/authStore";

/** Anyone landing on the old animal address is sent to that animal's record. */
function AnimalRecordRedirect() {
  const { animalId } = useParams<{ animalId: string }>();
  return <Navigate to={`/records/${animalId}`} replace />;
}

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
      {/* The herd lives in Registres now; old bookmarks keep working. */}
      <Route path="/animals" element={<Navigate to="/records" replace />} />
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
      {/* An animal's details now live in its record; the old address keeps working. */}
      <Route path="/animals/:animalId" element={<AnimalRecordRedirect />} />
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
        path="/records/:animalId"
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
        path="/farms/:farmId/modifier"
        element={
          <ProtectedRoute>
            <InternalLayout>
              <FarmEditPage />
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
        path="/evenements"
        element={
          <ProtectedRoute>
            <InternalLayout>
              <EventsPage />
            </InternalLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/cameras"
        element={
          <ProtectedRoute>
            <InternalLayout>
              <CamerasPage />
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
