-- MindBid Migration 004: Mystery Square Parity for Live Online Multiplayer
-- Matches the TypeScript engine's deterministic (seed % 3) Mystery Square rewards:
--   0 -> energy_jackpot (+25 Energy to winner)
--   1 -> bid_refund     (winner gets their winning bid refunded)
--   2 -> double_claim   (winner also claims an adjacent open square; skips already-claimed future rounds)

create or replace function public.find_adjacent_open_tile(
  p_board smallint[],
  p_tile smallint
)
returns smallint
language plpgsql
immutable
as $$
declare
  v_row int := p_tile / 5;
  v_col int := p_tile % 5;
  v_dirs int[][] := array[
    array[-1, 0], array[1, 0], array[0, -1], array[0, 1],
    array[-1, -1], array[-1, 1], array[1, -1], array[1, 1]
  ];
  v_d int[];
  v_nr int;
  v_nc int;
  v_idx smallint;
begin
  foreach v_d slice 1 in array v_dirs loop
    v_nr := v_row + v_d[1];
    v_nc := v_col + v_d[2];
    if v_nr >= 0 and v_nr < 5 and v_nc >= 0 and v_nc < 5 then
      v_idx := (v_nr * 5 + v_nc)::smallint;
      if p_board[v_idx + 1] = 0 then
        return v_idx;
      end if;
    end if;
  end loop;
  return null;
end;
$$;

drop function if exists public.resolve_match_round(public.matches, public.match_rounds);

create or replace function public.resolve_match_round_internal(
  p_match public.matches,
  p_round public.match_rounds
)
returns public.matches
language plpgsql
security definer
set search_path = public
as $$
declare
  v_p1_bid smallint := coalesce(p_round.p1_bid, 0);
  v_p2_bid smallint := coalesce(p_round.p2_bid, 0);
  v_p1_energy smallint := greatest(0, p_match.p1_energy - v_p1_bid);
  v_p2_energy smallint := greatest(0, p_match.p2_energy - v_p2_bid);
  v_outcome smallint := 3;
  v_surge_won boolean := false;
  v_mystery_reward text := null;
  v_bonus_tile smallint := null;
  v_bonus_coord text := null;
  v_seed_mod int := abs(p_match.seed) % 3;
  v_board smallint[] := p_match.board_state;
  v_tile smallint := p_round.tile_index;
  v_coord text;
  v_tag text := 'NORMAL';
  v_win_bid smallint;
  v_lose_bid smallint;
  v_bluff jsonb := p_match.biggest_bluff;
  v_win_line smallint[];
  v_status text := 'active';
  v_winner_id uuid := null;
  v_winner_slot smallint := 0;
  v_win_reason text := null;
  v_p1_tiles int := 0;
  v_p2_tiles int := 0;
  v_next_round smallint := p_match.current_round;
  v_next_deadline timestamptz := null;
  v_last_result jsonb;
  v_updated public.matches;
begin
  if v_p1_bid > v_p2_bid then
    v_outcome := 1;
  elsif v_p2_bid > v_p1_bid then
    v_outcome := 2;
  else
    v_outcome := 3;
  end if;

  v_board[v_tile + 1] := v_outcome;

  if p_match.current_round = p_match.surge_round and v_outcome in (1, 2) then
    v_surge_won := true;
    if v_seed_mod = 0 then
      v_mystery_reward := 'energy_jackpot';
      if v_outcome = 1 then v_p1_energy := v_p1_energy + 25;
      else v_p2_energy := v_p2_energy + 25; end if;
    elsif v_seed_mod = 1 then
      v_mystery_reward := 'bid_refund';
      if v_outcome = 1 then v_p1_energy := v_p1_energy + v_p1_bid;
      else v_p2_energy := v_p2_energy + v_p2_bid; end if;
    else
      v_bonus_tile := public.find_adjacent_open_tile(v_board, v_tile);
      if v_bonus_tile is not null then
        v_mystery_reward := 'double_claim';
        v_board[v_bonus_tile + 1] := v_outcome;
        v_bonus_coord := chr(65 + (v_bonus_tile % 5)) || ((v_bonus_tile / 5) + 1)::text;
      else
        v_mystery_reward := 'energy_jackpot';
        if v_outcome = 1 then v_p1_energy := v_p1_energy + 25;
        else v_p2_energy := v_p2_energy + 25; end if;
      end if;
    end if;
  end if;

  v_coord := chr(65 + (v_tile % 5)) || ((v_tile / 5) + 1)::text;

  if v_outcome = 3 then
    v_tag := case when v_p1_bid > 0 then 'CLASH' else 'NORMAL' end;
  else
    v_win_bid := case when v_outcome = 1 then v_p1_bid else v_p2_bid end;
    v_lose_bid := case when v_outcome = 1 then v_p2_bid else v_p1_bid end;
    if v_lose_bid = 0 and v_win_bid >= 18 then
      v_tag := 'BAITED';
    elsif v_surge_won then
      v_tag := 'SURGE';
    elsif v_lose_bid = 0 and v_win_bid <= 3 then
      v_tag := 'SNIPE';
    elsif (v_win_bid - v_lose_bid) = 1 then
      v_tag := 'BY_ONE';
    end if;
  end if;

  -- Track biggest bait (0 vs >0)
  if v_p1_bid = 0 and v_p2_bid > 0 then
    if v_bluff is null or v_p2_bid > coalesce((v_bluff->>'wastedEnergy')::int, 0) then
      v_bluff := jsonb_build_object(
        'round', p_match.current_round,
        'coord', v_coord,
        'victimSlot', 2,
        'winnerSlot', 1,
        'wastedEnergy', v_p2_bid
      );
    end if;
  elsif v_p2_bid = 0 and v_p1_bid > 0 then
    if v_bluff is null or v_p1_bid > coalesce((v_bluff->>'wastedEnergy')::int, 0) then
      v_bluff := jsonb_build_object(
        'round', p_match.current_round,
        'coord', v_coord,
        'victimSlot', 1,
        'winnerSlot', 2,
        'wastedEnergy', v_p1_bid
      );
    end if;
  end if;

  v_last_result := jsonb_build_object(
    'round', p_match.current_round,
    'tileIndex', v_tile,
    'coord', v_coord,
    'p1Bid', v_p1_bid,
    'p2Bid', v_p2_bid,
    'winner', v_outcome,
    'tag', v_tag,
    'surgeWon', v_surge_won,
    'mysteryReward', v_mystery_reward,
    'bonusTileCoord', v_bonus_coord
  );

  -- Mark round resolved
  update public.match_rounds
  set p1_bid = v_p1_bid,
      p2_bid = v_p2_bid,
      outcome = v_outcome,
      resolved_at = now()
  where id = p_round.id;

  -- Advance next playable round (skip any square already claimed by Double Claim)
  v_next_round := p_match.current_round + 1;
  while v_next_round <= 25 and v_board[p_match.auction_order[v_next_round] + 1] <> 0 loop
    v_next_round := v_next_round + 1;
  end loop;

  -- Check 4-in-a-row win
  if v_outcome in (1, 2) then
    v_win_line := public.check_four_in_a_row(v_board, v_outcome);
    if v_win_line is not null then
      v_status := 'finished';
      v_winner_slot := v_outcome;
      v_winner_id := case when v_outcome = 1 then p_match.player1_id else p_match.player2_id end;
      v_win_reason := '4_in_a_row';
    end if;
  end if;

  -- Check board end or double 0-Energy end
  if v_status = 'active' and (v_next_round > 25 or (v_p1_energy = 0 and v_p2_energy = 0)) then
    v_status := 'finished';
    select count(*) into v_p1_tiles from unnest(v_board) x where x = 1;
    select count(*) into v_p2_tiles from unnest(v_board) x where x = 2;

    if v_p1_tiles > v_p2_tiles then
      v_winner_slot := 1; v_winner_id := p_match.player1_id; v_win_reason := 'most_tiles';
    elsif v_p2_tiles > v_p1_tiles then
      v_winner_slot := 2; v_winner_id := p_match.player2_id; v_win_reason := 'most_tiles';
    elsif v_p1_energy > v_p2_energy then
      v_winner_slot := 1; v_winner_id := p_match.player1_id; v_win_reason := 'energy_tiebreak';
    elsif v_p2_energy > v_p1_energy then
      v_winner_slot := 2; v_winner_id := p_match.player2_id; v_win_reason := 'energy_tiebreak';
    else
      v_winner_slot := 0; v_winner_id := null; v_win_reason := 'draw';
    end if;
  end if;

  if v_status = 'active' then
    v_next_deadline := case
      when p_match.mode = 'friend_async' then now() + interval '24 hours'
      else now() + interval '12 seconds'
    end;
  else
    v_next_round := p_match.current_round;
  end if;

  update public.matches
  set p1_energy = v_p1_energy,
      p2_energy = v_p2_energy,
      p1_locked = false,
      p2_locked = false,
      board_state = v_board,
      current_round = v_next_round,
      round_deadline = v_next_deadline,
      last_round_result = v_last_result,
      status = v_status,
      winner_id = v_winner_id,
      win_reason = v_win_reason,
      win_line = v_win_line,
      biggest_bluff = v_bluff,
      updated_at = now()
  where id = p_match.id
  returning * into v_updated;

  if v_status = 'finished' and p_match.mode = 'ranked' and p_match.player2_id is not null then
    perform public.apply_match_elo(p_match.player1_id, p_match.player2_id, v_winner_slot);
  end if;

  -- Persist best 0-Energy bait on the baiter's profile when any online match finishes
  if v_status = 'finished' and v_bluff is not null then
    update public.profiles
    set best_bait_amount = greatest(best_bait_amount, coalesce((v_bluff->>'wastedEnergy')::int, 0))
    where id = case
      when (v_bluff->>'winnerSlot')::int = 1 then p_match.player1_id
      else p_match.player2_id
    end;
  end if;

  return v_updated;
end;
$$;
