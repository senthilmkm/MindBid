import {
  CENTER_BOUNTY_BONUS,
  PlayerSlot,
  RoundResult,
  SURGE_ENERGY_BONUS,
} from '@engine';
import React from 'react';

interface RevealBannerProps {
  result: RoundResult;
  mySlot: PlayerSlot;
  isShadow: boolean;
}

function getMysteryLabel(result: RoundResult, iWon: boolean): string | null {
  if (!result.surgeWon || !result.mysteryReward) return null;
  const who = iWon ? 'You' : 'Rival';
  switch (result.mysteryReward) {
    case 'energy_jackpot':
      return `❓ MYSTERY JACKPOT: ${who} gained +${SURGE_ENERGY_BONUS}⚡!`;
    case 'bid_refund':
      return `❓ FULL BID REFUND: ${who} kept ${result.coord} for FREE!`;
    case 'double_claim':
      return `❓ DOUBLE CLAIM: ${who} also grabbed ${result.bonusTileCoord ?? 'an adjacent square'}!`;
    case 'energy_siphon':
      return `🧛 ENERGY SIPHON: ${who} stole ${result.siphonAmount ?? 15}⚡ from ${iWon ? 'rival' : 'you'}!`;
    case 'rival_shatter':
      return `💥 RIVAL SHATTER: ${who} locked ${result.bonusTileCoord ?? 'a rival square'} into ✕!`;
  }
}

export const RevealBanner: React.FC<RevealBannerProps> = ({
  result,
  mySlot,
  isShadow,
}) => {
  const myBid = mySlot === 1 ? result.p1Bid : result.p2Bid;
  const oppBid = mySlot === 1 ? result.p2Bid : result.p1Bid;
  const iWon = result.winner === mySlot;
  const isTie = result.winner === 3;

  let headline = isTie
    ? `✕ Exact Tie on ${result.coord} — Locked!`
    : iWon
      ? `✅ You Claimed ${result.coord}!`
      : `🔺 Rival Claimed ${result.coord}`;

  if (result.tag === 'BAITED') {
    headline =
      result.baitVictim !== mySlot
        ? `🐍 BAITED! Rival burned ${oppBid}⚡ on your 0⚡ pass!`
        : `💀 BAITED! You burned ${myBid}⚡ on rival’s 0⚡ pass!`;
  } else if (result.tag === 'BY_ONE') {
    headline = iWon
      ? `🎯 RAZOR SNIPE! Won ${result.coord} by 1⚡!`
      : `😬 Rival edged ${result.coord} by 1⚡!`;
  } else if (result.tag === 'SNIPE') {
    headline = iWon
      ? `⚡ CHEAP SNIPE! Stole ${result.coord} for ${myBid}⚡!`
      : `⚡ Rival sniped ${result.coord} cheap!`;
  } else if (result.tag === 'CLASH') {
    headline = `⚔️ CLASH on ${result.coord} — Both tied & locked!`;
  }

  const shadowBidHint = isTie
    ? 'Exact Tie — rival bid matched yours'
    : Math.abs(myBid - oppBid) <= 2
      ? 'Close Call! (Rival bid hidden in Shadow Mode)'
      : 'Rival bid hidden in Shadow Mode';

  const mysteryText = getMysteryLabel(result, iWon);

  return (
    <div className="reveal-banner" data-testid="reveal-banner">
      <div className="reveal-tag">{headline}</div>
      <div className="reveal-bids">
        {isShadow ? (
          <>You bid {myBid}⚡ · {shadowBidHint}</>
        ) : (
          <>
            You bid <strong>{myBid}⚡</strong> vs. Rival <strong>{oppBid}⚡</strong>
          </>
        )}
      </div>
      {mysteryText && <div className="reveal-bonus">{mysteryText}</div>}
      {result.centerBountyWon && (
        <div className="reveal-bonus">
          🔥 CENTER BOUNTY: {iWon ? 'You' : 'Rival'} won C3 for +{CENTER_BOUNTY_BONUS}⚡!
        </div>
      )}
      {result.clashPenaltyApplied && result.clashPenaltyApplied > 0 && (
        <div className="reveal-bonus" style={{ color: 'var(--danger)' }}>
          💣 HIGH-STAKES CLASH: Both players burned -{result.clashPenaltyApplied}⚡ extra!
        </div>
      )}
    </div>
  );
};
