import {
  BoardChallenge,
  decodeBoardChallenge,
  encodeBoardChallenge,
  formatShareCard,
  ShareCardParams,
} from '@engine';
import { WEB_PLAY_URL } from './supabase';

export type ParsedJoinTarget =
  | { kind: 'room'; roomCode: string }
  | { kind: 'dare'; challenge: BoardChallenge; rawCode: string }
  | { kind: 'invalid' };

/**
 * Parses a pasted room code, invite URL, Board Dare code, or dare URL.
 */
export function parseSmartJoinInput(raw: string): ParsedJoinTarget {
  const trimmed = raw.trim();
  if (!trimmed) return { kind: 'invalid' };

  const dare = decodeBoardChallenge(trimmed);
  if (dare) {
    return { kind: 'dare', challenge: dare, rawCode: encodeBoardChallenge(dare) };
  }

  // Try URL query params (?room=ABCD or /join/ABCD)
  const roomQueryMatch = trimmed.match(/[?&]room=([A-Za-z0-9]{4})\b/i);
  if (roomQueryMatch) {
    return { kind: 'room', roomCode: roomQueryMatch[1].toUpperCase() };
  }
  const deepJoinMatch = trimmed.match(/join\/([A-Za-z0-9]{4})\b/i);
  if (deepJoinMatch) {
    return { kind: 'room', roomCode: deepJoinMatch[1].toUpperCase() };
  }

  const cleaned = trimmed.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (cleaned.length === 4) {
    return { kind: 'room', roomCode: cleaned };
  }

  return { kind: 'invalid' };
}

export function buildWebRoomUrl(roomCode: string, isShadow = false): string {
  const code = roomCode.trim().toUpperCase().slice(0, 4);
  return isShadow
    ? `${WEB_PLAY_URL}?room=${encodeURIComponent(code)}&shadow=1`
    : `${WEB_PLAY_URL}?room=${encodeURIComponent(code)}`;
}

export function buildWebDareUrl(challenge: BoardChallenge): string {
  const code = encodeBoardChallenge(challenge);
  return `${WEB_PLAY_URL}?dare=${encodeURIComponent(code)}`;
}

export function formatWebRoomInvite(
  roomCode: string,
  isShadow: boolean,
  isLiveTimer: boolean
): string {
  const url = buildWebRoomUrl(roomCode, isShadow);
  const tag = isShadow ? '🕶️ Shadow Mode' : '⚡ Classic';
  const pace = isLiveTimer ? '10s Blitz Timer' : 'No Timer';
  return [
    `Join my MindBid duel (${tag} · ${pace})!`,
    `Play right in your browser (no download): ${url}`,
    `Or enter Room Code: ${roomCode.toUpperCase()}`,
  ].join('\n');
}

export function formatWebDareText(
  challenge: BoardChallenge,
  awardLine?: string | null
): string {
  const code = encodeBoardChallenge(challenge);
  const url = buildWebDareUrl(challenge);
  const modePrefix = challenge.isShadow
    ? '🕶️ I just beat this MindBid SHADOW board blind'
    : '🎯 I just beat this MindBid board';
  const header = awardLine
    ? `${modePrefix} with ${challenge.targetEnergy}⚡ left (${awardLine})!`
    : `${modePrefix} with ${challenge.targetEnergy}⚡ left!`;
  const pitch = challenge.isShadow
    ? 'Think you can win the EXACT same 5×5 board without seeing the rival’s Energy or bids?'
    : 'Think you can outsmart the EXACT same 5×5 board & Mystery Square?';

  return [
    header,
    pitch,
    '',
    `Play my exact board instantly in browser: ${url}`,
    `Dare Code: ${code}`,
  ].join('\n');
}

export function formatWebShareCard(params: ShareCardParams): string {
  const base = formatShareCard(params);
  return base.replace(
    /Play MindBid: https?:\/\/\S+$/,
    `Play free in your browser: ${WEB_PLAY_URL}`
  );
}

export async function shareOrCopyText(
  text: string,
  title = 'MindBid Duel'
): Promise<'shared' | 'copied' | 'failed'> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text });
      return 'shared';
    } catch {
      // User cancelled or browser blocked native share — fall back to clipboard
    }
  }

  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return 'copied';
    } catch {
      // Fall through to legacy textarea copy
    }
  }

  if (typeof document !== 'undefined') {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if (ok) return 'copied';
    } catch {
      // Ignore
    }
  }

  return 'failed';
}
