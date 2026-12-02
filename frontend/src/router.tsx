import { createBrowserRouter } from "react-router-dom";
import { RequireAuth } from "./features/auth/auth";

// Each page loads its own code: dashboard users never download the landing
// page's map and animation libraries, and visitors never download the dashboard.
export const router = createBrowserRouter([
  { path: "/", lazy: async () => ({ Component: (await import("./features/landing/LandingPage")).LandingPage }) },
  { path: "/masuk", lazy: async () => ({ Component: (await import("./features/auth/LoginPage")).LoginPage }) },
  {
    path: "/dasbor",
    lazy: async () => {
      const { DashboardLayout } = await import("./features/dashboard/DashboardLayout");
      return {
        Component: () => (
          <RequireAuth>
            <DashboardLayout />
          </RequireAuth>
        ),
      };
    },
    children: [
      { index: true, lazy: async () => ({ Component: (await import("./features/dashboard/OverviewPage")).OverviewPage }) },
      { path: "anomali", lazy: async () => ({ Component: (await import("./features/dashboard/AnomaliesPage")).AnomaliesPage }) },
      { path: "statistik", lazy: async () => ({ Component: (await import("./features/dashboard/StatsPage")).StatsPage }) },
      {
        path: "kamera",
        lazy: async () => {
          const { CamerasPage } = await import("./features/dashboard/CamerasPage");
          return {
            Component: () => (
              <RequireAuth roles={["admin"]}>
                <CamerasPage />
              </RequireAuth>
            ),
          };
        },
      },
    ],
  },
]);
