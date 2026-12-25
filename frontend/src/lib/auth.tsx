import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { auth, clearSession, getRefreshToken, getToken, setSession } from "./api";

interface User {
  id: string; email: string; full_name: string; phone?: string | null; user_type: string;
  role: string; status: string; business_id: string | null; is_super_admin: boolean;
}

interface AuthCtx {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string, portal?: string) => Promise<User>;
  register: (body: any) => Promise<User>;
  logout: () => void;
  refresh: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>(null as any);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    if (!getToken() && !getRefreshToken()) { setUser(null); setLoading(false); return; }
    try { setUser(await auth.me()); }
    catch { clearSession(); setUser(null); }
    setLoading(false);
  };

  useEffect(() => { refresh(); }, []);

  const login = async (email: string, password: string, portal?: string) => {
    const res = await auth.login(email, password, portal);
    setSession(res.access_token, res.refresh_token);
    setUser(res.user);
    return res.user;
  };

  const register = async (body: any) => {
    const res = await auth.register(body);
    setSession(res.access_token, res.refresh_token);
    setUser(res.user);
    return res.user;
  };

  const logout = () => {
    void auth.logout();
    clearSession();
    setUser(null);
  };

  return <Ctx.Provider value={{ user, loading, login, register, logout, refresh }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
