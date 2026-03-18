import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import {
  appConfigDb,
  externalIdentitiesDb,
  userDb,
} from '../database/db.js';
import { AUTH_MODE, IS_CLOUDFLARE_ACCESS, IS_PLATFORM } from '../constants/config.js';
import {
  CLOUDFLARE_PROVIDER,
  getCloudflareAccessTokenFromHeaders,
  verifyCloudflareAccessToken,
} from '../utils/cloudflare-auth.js';

// Use env var if set, otherwise auto-generate a unique secret per installation
const JWT_SECRET = process.env.JWT_SECRET || appConfigDb.getOrCreateJwtSecret();
const CLOUDFLARE_SERVICE_USER_ID_KEY = 'cloudflare_service_user_id';
const CLOUDFLARE_SERVICE_USER_SYNTHETIC_KEY = 'cloudflare_service_user_is_synthetic';
const DEFAULT_CLOUDFLARE_SERVICE_USERNAME = 'cloudflare-service';

function toBool(value) {
  return value === '1' || value === 'true';
}

function getConfiguredCloudflareServiceUserId() {
  const rawValue = appConfigDb.get(CLOUDFLARE_SERVICE_USER_ID_KEY);
  const parsed = Number.parseInt(String(rawValue || ''), 10);
  return Number.isNaN(parsed) ? null : parsed;
}

export function getSyntheticCloudflareServiceUserId() {
  const serviceUserId = getConfiguredCloudflareServiceUserId();
  if (!serviceUserId) {
    return null;
  }

  return toBool(appConfigDb.get(CLOUDFLARE_SERVICE_USER_SYNTHETIC_KEY))
    ? serviceUserId
    : null;
}

function persistCloudflareServiceUser(serviceUserId, isSynthetic) {
  appConfigDb.set(CLOUDFLARE_SERVICE_USER_ID_KEY, String(serviceUserId));
  appConfigDb.set(CLOUDFLARE_SERVICE_USER_SYNTHETIC_KEY, isSynthetic ? '1' : '0');
}

function ensureCloudflareServiceUser() {
  const configuredId = getConfiguredCloudflareServiceUserId();
  if (configuredId) {
    const configuredUser = userDb.getUserById(configuredId);
    if (configuredUser) {
      return configuredUser;
    }
  }

  const existingUser = userDb.getFirstUser();
  if (existingUser) {
    persistCloudflareServiceUser(existingUser.id, false);
    return existingUser;
  }

  const randomPassword = crypto.randomBytes(32).toString('hex');
  const createdUser = userDb.createUser(DEFAULT_CLOUDFLARE_SERVICE_USERNAME, randomPassword);
  persistCloudflareServiceUser(createdUser.id, true);
  return userDb.getUserById(createdUser.id);
}

function toVisibleLocalUser(user) {
  return user
    ? {
        id: user.id,
        username: user.username,
        authProvider: 'local',
        authMode: AUTH_MODE,
        isAdmin: true,
      }
    : null;
}

function toVisibleExternalUser(identityRecord) {
  return {
    username: identityRecord.slug,
    email: identityRecord.email,
    pathSlug: identityRecord.slug,
    isAdmin: Boolean(identityRecord.is_admin),
    authProvider: CLOUDFLARE_PROVIDER,
    authMode: AUTH_MODE,
  };
}

async function authenticateCloudflareRequest(request) {
  const token = getCloudflareAccessTokenFromHeaders(request.headers || {});
  const verifiedIdentity = await verifyCloudflareAccessToken(token);
  const identityRecord = externalIdentitiesDb.upsert(
    CLOUDFLARE_PROVIDER,
    verifiedIdentity.email,
    verifiedIdentity.pathSlug,
  );
  const serviceUser = ensureCloudflareServiceUser();

  return {
    serviceUser,
    visibleUser: toVisibleExternalUser(identityRecord),
  };
}

function authenticateLocalRequest(request) {
  // Platform mode: use single database user
  if (IS_PLATFORM) {
    const user = userDb.getFirstUser();
    if (!user) {
      throw new Error('Platform mode: No user found in database');
    }

    return {
      serviceUser: user,
      visibleUser: toVisibleLocalUser(user),
    };
  }

  const authHeader = request.headers['authorization'];
  let token = authHeader && authHeader.split(' ')[1];

  if (!token && request.query?.token) {
    token = request.query.token;
  }

  if (!token) {
    const error = new Error('Access denied. No token provided.');
    error.statusCode = 401;
    throw error;
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = userDb.getUserById(decoded.userId);
    if (!user) {
      const error = new Error('Invalid token. User not found.');
      error.statusCode = 401;
      throw error;
    }

    if (decoded.exp && decoded.iat) {
      const now = Math.floor(Date.now() / 1000);
      const halfLife = (decoded.exp - decoded.iat) / 2;
      if (now > decoded.iat + halfLife && request.res) {
        const newToken = generateToken(user);
        request.res.setHeader('X-Refreshed-Token', newToken);
      }
    }

    return {
      serviceUser: user,
      visibleUser: toVisibleLocalUser(user),
    };
  } catch (error) {
    if (error.statusCode) {
      throw error;
    }

    const wrapped = new Error('Invalid token');
    wrapped.statusCode = 403;
    throw wrapped;
  }
}

async function authenticateRequest(request) {
  if (IS_CLOUDFLARE_ACCESS) {
    return authenticateCloudflareRequest(request);
  }

  return authenticateLocalRequest(request);
}

// Optional API key middleware
const validateApiKey = (req, res, next) => {
  if (!process.env.API_KEY) {
    return next();
  }

  const apiKey = req.headers['x-api-key'];
  if (apiKey !== process.env.API_KEY) {
    return res.status(401).json({ error: 'Invalid API key' });
  }
  next();
};

// Unified authentication middleware
const authenticateToken = async (req, res, next) => {
  try {
    req.res = res;
    const result = await authenticateRequest(req);
    req.user = result.serviceUser;
    req.visibleUser = result.visibleUser;
    next();
  } catch (error) {
    const statusCode = error.statusCode || (IS_CLOUDFLARE_ACCESS ? 401 : 500);
    if (statusCode >= 500) {
      console.error('Authentication error:', error);
      return res.status(statusCode).json({ error: error.message || 'Authentication failed' });
    }

    return res.status(statusCode).json({ error: error.message || 'Authentication failed' });
  } finally {
    delete req.res;
  }
};

// Generate JWT token for local auth mode
const generateToken = (user) => jwt.sign(
  {
    userId: user.id,
    username: user.username,
  },
  JWT_SECRET,
  { expiresIn: '7d' },
);

export function getVisibleAuthUser(req) {
  return req.visibleUser || toVisibleLocalUser(req.user);
}

export async function authenticateWebSocketRequest(req) {
  try {
    const result = await authenticateRequest(req);
    return {
      user: result.serviceUser,
      visibleUser: result.visibleUser,
    };
  } catch (error) {
    console.error('WebSocket authentication error:', error.message || error);
    return null;
  }
}

export {
  validateApiKey,
  authenticateToken,
  generateToken,
  authenticateRequest,
  JWT_SECRET,
};
