import type { ReactNode } from 'react';

export type AuthMode = 'local' | 'cloudflare-access';

export type AuthUser = {
  id?: number | string;
  username: string;
  email?: string | null;
  pathSlug?: string | null;
  isAdmin?: boolean;
  authProvider?: string;
  authMode?: AuthMode;
  [key: string]: unknown;
};

export type AuthActionResult = { success: true } | { success: false; error: string };

export type AuthSessionPayload = {
  token?: string;
  user?: AuthUser;
  error?: string;
  message?: string;
};

export type AuthStatusPayload = {
  needsSetup?: boolean;
  authMode?: AuthMode;
  requiresCloudflareAccess?: boolean;
};

export type AuthUserPayload = {
  authMode?: AuthMode;
  user?: AuthUser;
  error?: string;
  message?: string;
};

export type OnboardingStatusPayload = {
  hasCompletedOnboarding?: boolean;
};

export type ApiErrorPayload = {
  error?: string;
  message?: string;
};

export type AuthContextValue = {
  user: AuthUser | null;
  token: string | null;
  authMode: AuthMode;
  requiresCloudflareAccess: boolean;
  isLoading: boolean;
  needsSetup: boolean;
  hasCompletedOnboarding: boolean;
  error: string | null;
  login: (username: string, password: string) => Promise<AuthActionResult>;
  register: (username: string, password: string) => Promise<AuthActionResult>;
  logout: () => void;
  refreshOnboardingStatus: () => Promise<void>;
};

export type AuthProviderProps = {
  children: ReactNode;
};
