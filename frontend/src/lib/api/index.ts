import { demoApi } from "./demoApi";
import { httpApi } from "./httpApi";

export { ApiError, configureClient } from "./client";
export type * from "./types";

/** True under `npm run dev:demo` (`vite --mode demo`). No env file needed, so nothing to commit or leak. */
export const DEMO_MODE = import.meta.env.MODE === "demo";

export const api = DEMO_MODE ? demoApi : httpApi;
