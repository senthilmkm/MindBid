// Supabase Edge Function: revenuecat-webhook
// Receives RevenueCat webhook events and atomically updates public.profiles.is_lifetime.
// Deploy via: supabase functions deploy revenuecat-webhook
// Secrets required: REVENUECAT_WEBHOOK_SECRET, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

interface RevenueCatEvent {
  type: string;
  app_user_id?: string;
  entitlement_ids?: string[] | null;
  product_id?: string;
}

const GRANT_EVENTS = new Set([
  'INITIAL_PURCHASE',
  'NON_RENEWING_PURCHASE',
  'UNCANCELLATION',
  'TRANSFER',
]);

const REVOKE_EVENTS = new Set(['EXPIRATION', 'REFUND']);

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  const expectedSecret = Deno.env.get('REVENUECAT_WEBHOOK_SECRET');
  const authHeader = req.headers.get('Authorization');
  if (expectedSecret && authHeader !== `Bearer ${expectedSecret}`) {
    return new Response('Unauthorized', { status: 401 });
  }

  try {
    const body = (await req.json()) as { event?: RevenueCatEvent };
    const event = body.event;
    if (!event?.app_user_id || !event.type) {
      return new Response(JSON.stringify({ ignored: true }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const isLifetimeProduct =
      event.product_id === 'mindbid_lifetime_pass' ||
      (event.entitlement_ids ?? []).includes('lifetime');

    if (!isLifetimeProduct) {
      return new Response(JSON.stringify({ ignored: true, reason: 'Other product' }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, serviceKey);

    if (GRANT_EVENTS.has(event.type)) {
      const { error } = await supabase.rpc('set_lifetime_status', {
        p_user_id: event.app_user_id,
        p_is_lifetime: true,
      });
      if (error) throw error;
      return new Response(JSON.stringify({ ok: true, granted: true }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (REVOKE_EVENTS.has(event.type)) {
      const { error } = await supabase.rpc('set_lifetime_status', {
        p_user_id: event.app_user_id,
        p_is_lifetime: false,
      });
      if (error) throw error;
      return new Response(JSON.stringify({ ok: true, revoked: true }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ ok: true, ignored: event.type }), {
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});
