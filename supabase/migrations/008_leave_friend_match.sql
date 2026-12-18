-- MindBid — Migration 008: Cancel Waiting / Forfeit Active Private Friend Rooms
-- Allows players to cleanly dismiss abandoned or waiting Private Friend Rooms so
-- they never clutter Active Matches or Tab badges forever.

create or replace function public.leave_friend_match(p_match_id uuid)
returns public.matches
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_match public.matches;
  v_other_id uuid;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_match
  from public.matches
  where id = p_match_id
  for update;

  if not found then
    raise exception 'Match not found';
  end if;

  if v_match.mode not in ('friend_live', 'friend_async') then
    raise exception 'Only private friend rooms can be cancelled or forfeited here';
  end if;

  if v_uid <> v_match.player1_id and v_uid <> v_match.player2_id then
    raise exception 'You are not a player in this match';
  end if;

  if v_match.status in ('finished', 'abandoned') then
    return v_match;
  end if;

  -- Unstarted waiting room -> cancel cleanly
  if v_match.status = 'waiting' or v_match.player2_id is null then
    update public.matches
    set status = 'abandoned',
        round_deadline = null,
        updated_at = now()
    where id = v_match.id
    returning * into v_match;
    return v_match;
  end if;

  -- Active 2-player friend match -> award clean forfeit victory to the other friend
  v_other_id := case
    when v_uid = v_match.player1_id then v_match.player2_id
    else v_match.player1_id
  end;

  update public.matches
  set status = 'finished',
      winner_id = v_other_id,
      win_reason = 'forfeit',
      round_deadline = null,
      updated_at = now()
  where id = v_match.id
  returning * into v_match;

  return v_match;
end;
$$;

grant execute on function public.leave_friend_match(uuid) to authenticated;
