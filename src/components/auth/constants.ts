export const AUTH_TOKEN_STORAGE_KEY = 'auth-token';
export const AUTH_MODE_STORAGE_KEY = 'auth-mode';
export const LOCAL_AUTH_MODE = 'local';
export const CLOUDFLARE_ACCESS_AUTH_MODE = 'cloudflare-access';

export const AUTH_ERROR_MESSAGES = {
  authStatusCheckFailed: 'Failed to check authentication status',
  loginFailed: 'Login failed',
  registrationFailed: 'Registration failed',
  networkError: 'Network error. Please try again.',
  cloudflareAccessRequired: 'This installation must be accessed through its Cloudflare Access protected hostname.',
} as const;
