'use client';

import React, { createContext, useCallback, useContext, useState } from 'react';
import type { AuthUser, GatewayOrganizationSettings } from '@/lib/types';

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  settings: GatewayOrganizationSettings | null;
  authReady: boolean;
  authError: string | null;
  login: (username: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  updateToken: (nextToken: string) => void;
  setSettings: (nextSettings: GatewayOrganizationSettings) => void;
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  token: null,
  settings: null,
  authReady: true,
  authError: null,
  login: async () => false,
  logout: async () => {},
  updateToken: () => {},
  setSettings: () => {},
  authFetch: async () => new Response(null, { status: 401 }),
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Held strictly in React memory (never persisted to localStorage/sessionStorage)
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [settings, setSettings] = useState<GatewayOrganizationSettings | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const login = useCallback(async (username: string, password: string) => {
    setAuthError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = (await res.json()) as {
        user?: AuthUser;
        token?: string;
        settings?: GatewayOrganizationSettings;
        error?: string;
      };
      if (!res.ok || !data.user || !data.token) {
        setAuthError(data.error || 'Invalid username or password.');
        return false;
      }
      setUser(data.user);
      setToken(data.token);
      setSettings(data.settings ?? null);
      return true;
    } catch {
      setAuthError('Unable to reach authentication server.');
      return false;
    }
  }, []);

  const logout = useCallback(async () => {
    const activeToken = token;
    setUser(null);
    setToken(null);
    setSettings(null);
    setAuthError(null);
    if (activeToken) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${activeToken}` },
        });
      } catch {
        // Ignore network errors on sign-out
      }
    }
  }, [token]);

  const updateToken = useCallback((nextToken: string) => {
    setToken(nextToken);
  }, []);

  const authFetch = useCallback(
    async (input: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      const res = await fetch(input, { ...init, headers });
      if (res.status === 401) {
        setUser(null);
        setToken(null);
        setSettings(null);
        setAuthError('Your session expired or was revoked. Please sign in again.');
      }
      return res;
    },
    [token]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        settings,
        authReady: true,
        authError,
        login,
        logout,
        updateToken,
        setSettings,
        authFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
