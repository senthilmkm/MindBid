// Supabase Edge Function: send-turn-push
// Sends an Expo Push Notification when a friend locks in a bid in Async Friend Mode.
// Deploy via: supabase functions deploy send-turn-push

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

interface PushPayload {
  recipientUserId: string;
  senderName: string;
  matchId: string;
  round: number;
  roomCode?: string;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  try {
    const body = (await req.json()) as PushPayload;
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, serviceKey);

    const { data: profile } = await supabase
      .from('profiles')
      .select('expo_push_token')
      .eq('id', body.recipientUserId)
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
        title: `Your turn on MindBid! ⚡`,
        body: `${body.senderName} locked in Round ${body.round}. Outsmart them now!`,
        data: { matchId: body.matchId, roomCode: body.roomCode },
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
