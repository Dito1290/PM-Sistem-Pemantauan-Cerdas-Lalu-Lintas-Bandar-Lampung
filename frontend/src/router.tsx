import { createBrowserRouter, Link } from "react-router-dom";

/*
 * Every screen loads on first visit: a visitor who only reads the landing page
 * never downloads the dashboard, and a control-room operator who opens the
 * dashboard directly skips the landing page's animation libraries.
 */
export const router = createBrowserRouter([
  {
    path: "/",
    lazy: async () => ({ Component: (await import("./features/landing/LandingPage")).LandingPage }),
  },
  {
    path: "/masuk",
    lazy: async () => ({ Component: (await import("./features/auth/LoginPage")).LoginPage }),
  },
  {
    path: "/dasbor",
    lazy: async () => ({ Component: (await import("./features/dashboard/DashboardLayout")).DashboardLayout }),
    children: [
      {
        index: true,
        lazy: async () => ({ Component: (await import("./features/dashboard/overview/OverviewPage")).OverviewPage }),
      },
      {
        path: "kamera/:cameraId",
        lazy: async () => ({ Component: (await import("./features/dashboard/camera/CameraPage")).CameraPage }),
      },
      {
        path: "peringatan",
        lazy: async () => ({ Component: (await import("./features/dashboard/anomalies/AnomaliesPage")).AnomaliesPage }),
      },
      {
        path: "ruang-kendali",
        lazy: async () => ({ Component: (await import("./features/dashboard/control/ControlRoomPage")).ControlRoomPage }),
      },
      {
        path: "kelola",
        lazy: async () => ({ Component: (await import("./features/dashboard/manage/ManageCamerasPage")).ManageCamerasPage }),
      },
    ],
  },
  { path: "*", element: <NotFound /> },
]);

function NotFound() {
  return (
    <main className="page-x flex min-h-svh flex-col justify-center gap-6">
      <h1 className="text-head">Halaman tidak ditemukan</h1>
      <p className="max-w-[44ch]">Alamat ini tidak ada di CitySight.</p>
      <Link to="/" className="self-start underline underline-offset-4">
        Kembali ke beranda
      </Link>
    </main>
  );
}
