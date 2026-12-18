import { BotPersonality } from './constants';
import { sanitizeUsername } from './sanitize';

export interface BoardChallenge {
  seed: number;
  personality: BotPersonality;
  targetEnergy: number;
  targetRounds: number;
  challengerName: string;
  isShadow?: boolean;
}

export interface BoardChallengeVerdict {
  beatChallenger: boolean;
  tiedChallenger: boolean;
  headline: string;
  detail: string;
}

const PERSONALITY_TO_CODE: Record<BotPersonality, string> = {
  steady: 'S',
  bluffer: 'B',
  shark: 'H',
};

const CODE_TO_PERSONALITY: Record<string, BotPersonality> = {
  S: 'steady',
  B: 'bluffer',
  H: 'shark',
};

export const PERSONALITY_DISPLAY_NAME: Record<BotPersonality, string> = {
  steady: 'Steady AI',
  bluffer: 'Bluffer AI',
  shark: 'Shark AI',
};

const CHALLENGE_CODE_RE =
  /MB-([A-Z0-9]{1,8})-([SBH])-([A-Z0-9]{1,3})-([A-Z0-9]{1,2})-([A-Za-z0-9_]{1,16})(-SH)?/i;

/**
 * Encodes a deterministic MindBid board + target score into a compact, shareable dare code.
 * Example: MB-3Z8Q-B-16-8-EchoKing (or MB-3Z8Q-B-16-8-EchoKing-SH for Shadow Mode)
 */
export function encodeBoardChallenge(challenge: BoardChallenge): string {
  const safeSeed = Math.max(1, Math.min(2147483647, Math.floor(Math.abs(challenge.seed))));
  const pCode = PERSONALITY_TO_CODE[challenge.personality];
  const safeEnergy = Math.max(0, Math.min(250, Math.floor(challenge.targetEnergy)));
  const safeRounds = Math.max(1, Math.min(25, Math.floor(challenge.targetRounds)));
  const slug = sanitizeUsername(challenge.challengerName, 'Rival')
    .replace(/[^A-Za-z0-9_]/g, '')
    .slice(0, 16) || 'Rival';

  const base = `MB-${safeSeed.toString(36).toUpperCase()}-${pCode}-${safeEnergy.toString(36).toUpperCase()}-${safeRounds.toString(36).toUpperCase()}-${slug}`;
  return challenge.isShadow ? `${base}-SH` : base;
}

/**
 * Decodes a MindBid Board Dare code from a raw code, deep link, URL, or pasted iMessage text.
 */
export function decodeBoardChallenge(raw: string | null | undefined): BoardChallenge | null {
  if (!raw || typeof raw !== 'string') return null;
  const match = raw.trim().match(CHALLENGE_CODE_RE);
  if (!match) return null;

  const [, seedStr, pCodeRaw, energyStr, roundsStr, nameSlug, shadowFlag] = match;
  const seed = parseInt(seedStr, 36);
  const personality = CODE_TO_PERSONALITY[pCodeRaw.toUpperCase()];
  const targetEnergy = parseInt(energyStr, 36);
  const targetRounds = parseInt(roundsStr, 36);

  if (
    !Number.isFinite(seed) ||
    seed < 1 ||
    !personality ||
    !Number.isFinite(targetEnergy) ||
    targetEnergy < 0 ||
    targetEnergy > 250 ||
    !Number.isFinite(targetRounds) ||
    targetRounds < 1 ||
    targetRounds > 25
  ) {
    return null;
  }

  return {
    seed,
    personality,
    targetEnergy,
    targetRounds,
    challengerName: nameSlug,
    ...(shadowFlag ? { isShadow: true } : {}),
  };
}

/**
 * Compares a player's completed match against a friend's Board Dare target.
 */
export function evaluateBoardChallenge(
  challenge: BoardChallenge,
  result: { won: boolean; myEnergyLeft: number; roundsPlayed: number }
): BoardChallengeVerdict {
  const { challengerName, targetEnergy, targetRounds } = challenge;
  const { won, myEnergyLeft, roundsPlayed } = result;

  if (!won) {
    return {
      beatChallenger: false,
      tiedChallenger: false,
      headline: `💀 ${challengerName} Keeps the Crown!`,
      detail: `Win this board with over ${targetEnergy}⚡ left to beat ${challengerName}.`,
    };
  }

  if (myEnergyLeft > targetEnergy) {
    const diff = myEnergyLeft - targetEnergy;
    return {
      beatChallenger: true,
      tiedChallenger: false,
      headline: `🏆 YOU BEAT ${challengerName.toUpperCase()} BY +${diff}⚡!`,
      detail: `You won with ${myEnergyLeft}⚡ left vs ${challengerName}’s ${targetEnergy}⚡!`,
    };
  }

  if (myEnergyLeft === targetEnergy) {
    if (roundsPlayed < targetRounds) {
      return {
        beatChallenger: true,
        tiedChallenger: false,
        headline: `🏆 FASTER WIN THAN ${challengerName.toUpperCase()}!`,
        detail: `Tied at ${myEnergyLeft}⚡ left, finished in ${roundsPlayed} rounds vs ${targetRounds}!`,
      };
    }
    if (roundsPlayed === targetRounds) {
      return {
        beatChallenger: false,
        tiedChallenger: true,
        headline: `🤝 EXACT TIE WITH ${challengerName.toUpperCase()}!`,
        detail: `Both won with ${myEnergyLeft}⚡ left in ${roundsPlayed} rounds!`,
      };
    }
  }

  return {
    beatChallenger: false,
    tiedChallenger: false,
    headline: `🔥 SO CLOSE! ${challengerName} Still Leads`,
    detail: `You won with ${myEnergyLeft}⚡ left — beat ${targetEnergy}⚡ to take the crown!`,
  };
}

/**
 * Builds the viral share message for "Dare a Friend (Same Board)".
 */
export function formatChallengeShareText(
  challenge: BoardChallenge,
  awardLine?: string | null
): string {
  const code = encodeBoardChallenge(challenge);
  const modePrefix = challenge.isShadow
    ? '🕶️ I just beat this MindBid SHADOW board blind'
    : '🎯 I just beat this MindBid board';
  const header = awardLine
    ? `${modePrefix} with ${challenge.targetEnergy}⚡ left (${awardLine})!`
    : `${modePrefix} with ${challenge.targetEnergy}⚡ left!`;
  const darePitch = challenge.isShadow
    ? 'Think you can win the EXACT same 5×5 board without seeing the rival’s Energy or bids?'
    : 'Think you can outsmart the EXACT same 5×5 board & Mystery Square?';

  return [
    header,
    darePitch,
    '',
    `Tap to play my board: mindbid://challenge/${code}`,
    `Or paste Dare Code in MindBid → Friends: ${code}`,
    '',
    `Get MindBid: https://senthilmkm.github.io/MindBid/`,
  ].join('\n');
}
