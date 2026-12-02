import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { api, loadSession, saveSession, setUnauthorizedHandler, type Role, type Session, type User } from "@/lib/api";

type LoginResponse = { access_token: string; expires_in: number; user: User };

type AuthValue = {
  session: Session | null;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState(loadSession);

  const clear = useCallback(() => {
    saveSession(null);
    setSession(null);
  }, []);

  useEffect(() => setUnauthorizedHandler(clear), [clear]);

  // Leave the dashboard the moment the token expires, not on the next failed request.
  useEffect(() => {
    if (!session) return;
    const timer = window.setTimeout(clear, session.expiresAt - Date.now());
    return () => window.clearTimeout(timer);
  }, [session, clear]);

  const login = useCallback(async (username: string, password: string) => {
    const { data } = await api<LoginResponse>("/api/auth/login", { method: "POST", json: { username, password } });
    const next = { token: data.access_token, user: data.user, expiresAt: Date.now() + data.expires_in * 1000 };
    saveSession(next);
    setSession(next);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api("/api/auth/logout", { method: "POST" }); // revokes the token server-side
    } catch {
      // Already expired or offline: forgetting it locally is enough.
    }
    clear();
  }, [clear]);

  const value = useMemo(() => ({ session, login, logout }), [session, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside <AuthProvider>");
  return value;
}

/** Signed-in users only; with `roles`, only those roles (others go to the dashboard home). */
export function RequireAuth({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { session } = useAuth();
  const location = useLocation();
  if (!session) return <Navigate to="/masuk" replace state={{ from: location.pathname + location.search }} />;
  if (roles && !roles.includes(session.user.role)) return <Navigate to="/dasbor" replace />;
  return children;
}
