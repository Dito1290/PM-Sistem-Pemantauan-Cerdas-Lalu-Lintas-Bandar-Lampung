import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, ApiError, configureClient, type User } from "@/lib/api";
import { clearSession, readSession, writeSession, type Session } from "./session";

/** Why the user was signed out, shown once on the login page. */
export type SignOutReason = "expired" | "revoked" | null;

type AuthValue = {
  status: "checking" | "signed-in" | "signed-out";
  user: User | null;
  token: string | null;
  reason: SignOutReason;
  login: (username: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

const REASONS: Record<string, SignOutReason> = {
  token_expired: "expired",
  token_revoked: "revoked",
  invalid_token: "revoked",
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const initial = useRef(readSession());
  const [session, setSession] = useState<Session | null>(initial.current);
  const [status, setStatus] = useState<AuthValue["status"]>(initial.current ? "checking" : "signed-out");
  const [reason, setReason] = useState<SignOutReason>(null);
  const tokenRef = useRef<string | null>(initial.current?.token ?? null);

  const end = useCallback(
    (why: SignOutReason) => {
      clearSession();
      tokenRef.current = null;
      setSession(null);
      setStatus("signed-out");
      setReason(why);
      queryClient.clear();
    },
    [queryClient],
  );

  useEffect(() => {
    configureClient({
      getToken: () => tokenRef.current,
      // Already signed out (a request still in flight at logout): keep the plain sign-out.
      onUnauthorized: (code) => {
        if (tokenRef.current) end(REASONS[code] ?? "revoked");
      },
    });
  }, [end]);

  // A stored session is trusted only after the server confirms it (role may have changed).
  useEffect(() => {
    if (!initial.current) return;
    api
      .me()
      .then((user) => {
        const next = { ...initial.current!, user };
        writeSession(next);
        setSession(next);
        setStatus("signed-in");
      })
      .catch((error) => {
        // A 401 already ended the session through onUnauthorized. Any other failure
        // (backend down, network) keeps the stored session; the screens show the error.
        if (!(error instanceof ApiError && error.status === 401)) setStatus("signed-in");
      });
  }, [end]);

  // Sign out on the dot when the token runs out, instead of on the next failed request.
  useEffect(() => {
    if (!session) return;
    const timer = window.setTimeout(() => end("expired"), session.expiresAt - Date.now());
    return () => window.clearTimeout(timer);
  }, [session, end]);

  const login = useCallback(async (username: string, password: string) => {
    const result = await api.login(username, password);
    const next: Session = { token: result.access_token, expiresAt: Date.now() + result.expires_in * 1000, user: result.user };
    writeSession(next);
    tokenRef.current = next.token;
    setSession(next);
    setStatus("signed-in");
    setReason(null);
    return result.user;
  }, []);

  const logout = useCallback(async () => {
    await api.logout().catch(() => undefined);
    end(null);
  }, [end]);

  const value = useMemo<AuthValue>(
    () => ({ status, user: session?.user ?? null, token: session?.token ?? null, reason, login, logout }),
    [status, session, reason, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside <AuthProvider>.");
  return value;
}
