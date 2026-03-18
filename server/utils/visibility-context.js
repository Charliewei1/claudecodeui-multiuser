import { externalIdentitiesDb } from '../database/db.js';
import { IS_CLOUDFLARE_ACCESS } from '../constants/config.js';
import { CLOUDFLARE_PROVIDER } from './cloudflare-auth.js';

export function getVisibilityOptionsForUser(currentSlug, workspaceRoot) {
  if (!IS_CLOUDFLARE_ACCESS || !currentSlug) {
    return null;
  }

  return {
    currentSlug,
    knownSlugs: externalIdentitiesDb.getKnownSlugs(CLOUDFLARE_PROVIDER),
    workspaceRoot,
  };
}

export function getVisibilityOptionsForRequest(req, workspaceRoot) {
  return getVisibilityOptionsForUser(req.visibleUser?.pathSlug || null, workspaceRoot);
}
