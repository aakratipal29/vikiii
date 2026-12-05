import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { AuthResponseData, AuthUser, UserProfile } from '@vikiii/shared';
import { getSupabaseBrowserClient } from '../config/supabase';
import {
  fetchCurrentUser,
  loginAccount,
  logoutAccount,
  registerAccount,
  setAuthTokenGetter,
  updateMyProfile,
} from '../services/api';

interface AuthContextValue {
  user: AuthUser | null;
  profile: UserProfile | null;
  accessToken: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<AuthResponseData>;
  register: (payload: {
    email: string;
    password: string;
    fullName?: string;
    timezone?: string;
  }) => Promise<AuthResponseData>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateProfile: (payload: { fullName?: string | null; timezone?: string }) => Promise<UserProfile>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setAuthTokenGetter(() => accessToken);
  }, [accessToken]);

  const hydrateFromToken = useCallback(async (token: string) => {
    setAuthTokenGetter(() => token);
    try {
      const data = await fetchCurrentUser();
      setUser(data.user);
      setProfile(data.profile);
    } catch {
      // Profile table may still be initializing or token expired; keep minimal auth state if valid
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    const supabase = getSupabaseBrowserClient();

    if (!supabase) {
      setLoading(false);
      return;
    }

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!mounted) return;
        const session = data.session;
        if (session?.access_token && session.user) {
          setAccessToken(session.access_token);
          setUser({ id: session.user.id, email: session.user.email ?? '' });
          await hydrateFromToken(session.access_token);
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      if (session?.access_token && session.user) {
        setAccessToken(session.access_token);
        setUser({ id: session.user.id, email: session.user.email ?? '' });
      } else {
        setAccessToken(null);
        setUser(null);
        setProfile(null);
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [hydrateFromToken]);

  const applyAuthResult = useCallback(async (res: AuthResponseData) => {
    if (res.session) {
      setAccessToken(res.session.accessToken);
      setAuthTokenGetter(() => res.session!.accessToken);
      setUser(res.user);
      setProfile(res.profile);

      const supabase = getSupabaseBrowserClient();
      if (supabase) {
        await supabase.auth.setSession({
          access_token: res.session.accessToken,
          refresh_token: res.session.refreshToken,
        });
      }
    }
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await loginAccount({ email, password });
      await applyAuthResult(res);
      return res;
    },
    [applyAuthResult]
  );

  const register = useCallback(
    async (payload: {
      email: string;
      password: string;
      fullName?: string;
      timezone?: string;
    }) => {
      const res = await registerAccount(payload);
      await applyAuthResult(res);
      return res;
    },
    [applyAuthResult]
  );

  const logout = useCallback(async () => {
    try {
      if (accessToken) {
        await logoutAccount();
      }
    } catch {
      // Proceed with local session teardown even if backend call fails
    } finally {
      const supabase = getSupabaseBrowserClient();
      if (supabase) {
        await supabase.auth.signOut();
      }
      setAccessToken(null);
      setUser(null);
      setProfile(null);
    }
  }, [accessToken]);

  const refreshProfile = useCallback(async () => {
    if (!accessToken) return;
    await hydrateFromToken(accessToken);
  }, [accessToken, hydrateFromToken]);

  const updateProfile = useCallback(
    async (payload: { fullName?: string | null; timezone?: string }) => {
      const updated = await updateMyProfile(payload);
      setProfile(updated);
      return updated;
    },
    []
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      accessToken,
      loading,
      login,
      register,
      logout,
      refreshProfile,
      updateProfile,
    }),
    [user, profile, accessToken, loading, login, register, logout, refreshProfile, updateProfile]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
