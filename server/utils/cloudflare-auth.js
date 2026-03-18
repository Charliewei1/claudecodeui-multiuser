import { createRemoteJWKSet, jwtVerify } from 'jose';

export const CLOUDFLARE_PROVIDER = 'cloudflare-access';

const PUBLIC_SUFFIX = '-public';
const jwksCache = new Map();

function normalizeTeamDomainBase(input) {
  const trimmed = String(input || '').trim();
  if (!trimmed) {
    throw new Error('CLOUDFLARE_ACCESS_TEAM_DOMAIN is required');
  }

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed.replace(/\/+$/, '');
  }

  if (trimmed.includes('.cloudflareaccess.com')) {
    return `https://${trimmed.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;
  }

  return `https://${trimmed}.cloudflareaccess.com`;
}

export function getCloudflareIssuerBase() {
  return normalizeTeamDomainBase(process.env.CLOUDFLARE_ACCESS_TEAM_DOMAIN);
}

function getJwks(baseUrl) {
  const existing = jwksCache.get(baseUrl);
  if (existing) {
    return existing;
  }

  const next = createRemoteJWKSet(new URL(`${baseUrl}/cdn-cgi/access/certs`));
  jwksCache.set(baseUrl, next);
  return next;
}

export function parseCookieHeader(cookieHeader = '') {
  return cookieHeader
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .reduce((cookies, pair) => {
      const separatorIndex = pair.indexOf('=');
      if (separatorIndex === -1) {
        return cookies;
      }

      const name = pair.slice(0, separatorIndex).trim();
      const value = pair.slice(separatorIndex + 1).trim();
      if (name) {
        cookies[name] = decodeURIComponent(value);
      }

      return cookies;
    }, {});
}

export function getCloudflareAccessTokenFromHeaders(headers = {}) {
  const headerToken = headers['cf-access-jwt-assertion'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }

  const cookies = parseCookieHeader(headers.cookie || '');
  return cookies.CF_Authorization || cookies.cf_authorization || null;
}

export function normalizeExternalSlug(value = '') {
  const normalized = String(value)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[._-]+|[._-]+$/g, '');

  return normalized || 'user';
}

export function derivePathSlugFromEmail(email = '') {
  const localPart = String(email).split('@')[0] || '';
  return normalizeExternalSlug(localPart);
}

export function getPublicSlugName(slug = '') {
  return `${slug}${PUBLIC_SUFFIX}`;
}

export async function verifyCloudflareAccessToken(token) {
  if (!token) {
    throw new Error('Cloudflare Access token not found');
  }

  const audience = process.env.CLOUDFLARE_ACCESS_AUD;
  if (!audience) {
    throw new Error('CLOUDFLARE_ACCESS_AUD is required');
  }

  const issuerBase = getCloudflareIssuerBase();
  const JWKS = getJwks(issuerBase);
  const result = await jwtVerify(token, JWKS, {
    issuer: issuerBase,
    audience,
  });

  const email = typeof result.payload.email === 'string'
    ? result.payload.email.trim().toLowerCase()
    : '';

  if (!email) {
    throw new Error('Cloudflare Access token did not contain an email claim');
  }

  return {
    email,
    pathSlug: derivePathSlugFromEmail(email),
    authProvider: CLOUDFLARE_PROVIDER,
    payload: result.payload,
  };
}
