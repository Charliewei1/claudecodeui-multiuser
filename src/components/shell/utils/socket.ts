import { IS_PLATFORM } from '../../../constants/config';
import {
  AUTH_MODE_STORAGE_KEY,
  AUTH_TOKEN_STORAGE_KEY,
  CLOUDFLARE_ACCESS_AUTH_MODE,
} from '../../auth/constants';
import type { ShellIncomingMessage, ShellOutgoingMessage } from '../types/types';

export function getShellWebSocketUrl(): string | null {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const authMode = localStorage.getItem(AUTH_MODE_STORAGE_KEY);

  if (IS_PLATFORM || authMode === CLOUDFLARE_ACCESS_AUTH_MODE) {
    return `${protocol}//${window.location.host}/shell`;
  }

  const token = localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
  if (!token) {
    console.error('No authentication token found for Shell WebSocket connection');
    return null;
  }

  return `${protocol}//${window.location.host}/shell?token=${encodeURIComponent(token)}`;
}

export function parseShellMessage(payload: string): ShellIncomingMessage | null {
  try {
    return JSON.parse(payload) as ShellIncomingMessage;
  } catch {
    return null;
  }
}

export function sendSocketMessage(ws: WebSocket | null, message: ShellOutgoingMessage): void {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(message));
  }
}
