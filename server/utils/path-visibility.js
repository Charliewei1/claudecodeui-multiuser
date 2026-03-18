import path from 'path';
import { getPublicSlugName } from './cloudflare-auth.js';

const SHARED_VISIBILITY = 'shared';
const PRIVATE_VISIBILITY = 'private';
const PUBLIC_VISIBILITY = 'public';

function normalizeRoot(rootPath) {
  return path.resolve(rootPath || path.sep);
}

function normalizeTarget(targetPath) {
  return path.resolve(targetPath || path.sep);
}

export function getPathVisibility(targetPath, {
  currentSlug = null,
  knownSlugs = [],
  workspaceRoot = path.sep,
} = {}) {
  const resolvedRoot = normalizeRoot(workspaceRoot);
  const resolvedTarget = normalizeTarget(targetPath);
  const insideRoot = resolvedTarget === resolvedRoot || resolvedTarget.startsWith(`${resolvedRoot}${path.sep}`);

  if (!insideRoot) {
    return {
      visibility: SHARED_VISIBILITY,
      ownerSlug: null,
      isVisible: true,
      canCreate: true,
      markerSegment: null,
    };
  }

  const relativePath = path.relative(resolvedRoot, resolvedTarget);
  const segments = relativePath
    .split(path.sep)
    .map((segment) => segment.trim())
    .filter(Boolean);
  const slugSet = new Set(knownSlugs);

  for (const segment of segments) {
    if (slugSet.has(segment)) {
      const isOwner = Boolean(currentSlug) && segment === currentSlug;
      return {
        visibility: PRIVATE_VISIBILITY,
        ownerSlug: segment,
        isVisible: isOwner,
        canCreate: isOwner,
        markerSegment: segment,
      };
    }

    if (segment.endsWith('-public')) {
      const ownerSlug = segment.slice(0, -'-public'.length);
      if (slugSet.has(ownerSlug)) {
        const isOwner = Boolean(currentSlug) && ownerSlug === currentSlug;
        return {
          visibility: PUBLIC_VISIBILITY,
          ownerSlug,
          isVisible: true,
          canCreate: isOwner,
          markerSegment: segment,
        };
      }
    }
  }

  return {
    visibility: SHARED_VISIBILITY,
    ownerSlug: null,
    isVisible: true,
    canCreate: true,
    markerSegment: null,
  };
}

export function isPathVisible(targetPath, options) {
  return getPathVisibility(targetPath, options).isVisible;
}

export function canCreateAtPath(targetPath, options) {
  return getPathVisibility(targetPath, options).canCreate;
}

export function filterVisibleItems(items = [], getPath, options) {
  return items.filter((item) => isPathVisible(getPath(item), options));
}

export function getVisibleDirectorySuggestions(suggestions = [], options) {
  return suggestions.filter((suggestion) => isPathVisible(suggestion.path, options));
}

export function getAllowedUserDirectories(currentSlug) {
  if (!currentSlug) {
    return [];
  }

  return [currentSlug, getPublicSlugName(currentSlug)];
}
