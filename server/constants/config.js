/**
 * Environment Flag: Is Platform
 * Indicates if the app is running in Platform mode (hosted) or OSS mode (self-hosted)
 */
export const IS_PLATFORM = process.env.VITE_IS_PLATFORM === 'true';

export const AUTH_MODE = process.env.AUTH_MODE === 'cloudflare-access'
  ? 'cloudflare-access'
  : 'local';

export const IS_CLOUDFLARE_ACCESS = AUTH_MODE === 'cloudflare-access';
