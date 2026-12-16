// Supabase Edge Function: revenuecat-webhook
// Receives RevenueCat webhook events and atomically updates public.profiles.is_lifetime.
// Deploy with Verify JWT = OFF (uses its own Bearer REVENUECAT_WEBHOOK_SECRET check).
// Secret required in Supabase Dashboard -> Edge Functions -> Secrets:
//   REVENUECAT_WEBHOOK_SECRET
// (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are auto-injected by Supabase.)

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

  // Fail closed: reject all requests if secret is missing or mismatched
  const expectedSecret = Deno.env.get('REVENUECAT_WEBHOOK_SECRET');
  if (!expectedSecret) {
    return new Response('Webhook secret not configured', { status: 500 });
  }
  const authHeader = req.headers.get('Authorization');
  if (authHeader !== `Bearer ${expectedSecret}`) {
    return new Response('Unauthorized', { status: 401 });
  }

  try {
    const body = (await req.json()) as { event?: RevenueCatEvent };
    const event = body.event;
    if (!event?.type) {
      return new Response(JSON.stringify({ ignored: true }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (event.type === 'TEST') {
      return new Response(JSON.stringify({ ok: true, test: true }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (!event.app_user_id) {
      return new Response(JSON.stringify({ ignored: true, reason: 'Missing app_user_id' }), {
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
