// Starts a Stripe Checkout payment: £29 one-off check, or £14/month home cover.
import Stripe from 'stripe';
import { caller, json, origin } from './_lib.js';

export async function POST(request) {
  const who = await caller(request);
  if (!who) return json(401, { error: 'Please sign in again.' });
  if (!process.env.STRIPE_SECRET_KEY) return json(503, { error: 'Payments are not set up yet.' });
  const { caseId, kind } = await request.json().catch(() => ({}));
  const { data: c } = await who.db.from('cases').select('id, created_by, paid, plan').eq('id', caseId).maybeSingle();
  if (!c || c.created_by !== who.user.id) return json(404, { error: 'Case not found.' });
  const cover = kind === 'cover' || kind === 'upgrade';
  if (!cover && c.paid) return json(400, { error: 'This case is already paid for.' });

  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  const base = origin(request);
  const meta = { case_id: c.id, user_id: who.user.id, kind: cover ? (kind === 'upgrade' ? 'upgrade' : 'cover') : 'check' };
  const session = await stripe.checkout.sessions.create({
    mode: cover ? 'subscription' : 'payment',
    line_items: [{ price: cover ? process.env.STRIPE_PRICE_COVER : process.env.STRIPE_PRICE_CHECK, quantity: 1 }],
    client_reference_id: c.id,
    customer: who.profile.stripe_customer || undefined,
    customer_email: who.profile.stripe_customer ? undefined : who.user.email,
    metadata: meta,
    ...(cover ? { subscription_data: { metadata: meta } } : { payment_intent_data: { metadata: meta } }),
    success_url: `${base}/?paid=${c.id}#mine`,
    cancel_url: `${base}/?cancelled=1#mine`
  });
  return json(200, { url: session.url });
}
