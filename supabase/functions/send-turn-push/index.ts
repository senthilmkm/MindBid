// Supabase Edge Function: send-turn-push
// Sends an Expo Push Notification when a friend locks in a bid in Take-Turns (24h) mode.
// Supports both Supabase Database Webhook payloads (public.matches UPDATE) and direct internal calls.
// Protected by Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY> (or Verify JWT = ON).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

interface DirectPushPayload {
  recipientUserId: string;
  senderName: string;
  matchId: string;
  round: number;
  roomCode?: string;
}

interface MatchDbRecord {
  id: string;
  mode: string;
  status: string;
  room_code: string | null;
  player1_id: string;
  player2_id: string | null;
  p1_locked: boolean;
  p2_locked: boolean;
  current_round: number;
}

interface DbWebhookPayload {
  type?: string;
  table?: string;
  record?: MatchDbRecord;
  old_record?: MatchDbRecord;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const pushSecret = Deno.env.get('TURN_PUSH_SECRET');
  const authHeader = req.headers.get('Authorization');

  // Require either service_role Bearer token or optional TURN_PUSH_SECRET
  const validServiceAuth = authHeader === `Bearer ${serviceKey}`;
  const validPushSecret = Boolean(pushSecret && authHeader === `Bearer ${pushSecret}`);
  if (!validServiceAuth && !validPushSecret) {
    return new Response('Unauthorized', { status: 401 });
  }

  try {
    const raw = (await req.json()) as DirectPushPayload & DbWebhookPayload;
    const supabase = createClient(supabaseUrl, serviceKey);

    let recipientUserId: string | null = null;
    let senderName = 'Your friend';
    let matchId = '';
    let round = 1;
    let roomCode: string | undefined;

    if (raw.record && raw.old_record && raw.table === 'matches') {
      const rec = raw.record;
      const old = raw.old_record;
      if (rec.mode !== 'friend_async' || rec.status !== 'active' || !rec.player2_id) {
        return new Response(JSON.stringify({ skipped: true, reason: 'Not active async friend match' }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }

      let senderId: string | null = null;
      if (!old.p1_locked && rec.p1_locked && !rec.p2_locked) {
        senderId = rec.player1_id;
        recipientUserId = rec.player2_id;
      } else if (!old.p2_locked && rec.p2_locked && !rec.p1_locked) {
        senderId = rec.player2_id;
        recipientUserId = rec.player1_id;
      } else {
        return new Response(JSON.stringify({ skipped: true, reason: 'No waiting friend turn transition' }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }

      const { data: senderProfile } = await supabase
        .from('profiles')
        .select('username')
        .eq('id', senderId)
        .single();
      if (senderProfile?.username) senderName = senderProfile.username;

      matchId = rec.id;
      round = rec.current_round;
      roomCode = rec.room_code ?? undefined;
    } else if (raw.recipientUserId && raw.matchId) {
      recipientUserId = raw.recipientUserId;
      senderName = raw.senderName || 'Your friend';
      matchId = raw.matchId;
      round = raw.round ?? 1;
      roomCode = raw.roomCode;
    } else {
      return new Response(JSON.stringify({ skipped: true, reason: 'Invalid payload' }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('expo_push_token')
      .eq('id', recipientUserId)
      .single();

    if (!profile?.expo_push_token) {
      return new Response(JSON.stringify({ skipped: true, reason: 'No push token' }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const expoRes = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to: profile.expo_push_token,
        sound: 'default',
        title: 'Your turn on MindBid! ⚡',
        body: `${senderName} locked in Round ${round}. Outsmart them now!`,
        data: { matchId, roomCode },
      }),
    });

    const result = await expoRes.json();
    return new Response(JSON.stringify({ sent: true, result }), {
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});
