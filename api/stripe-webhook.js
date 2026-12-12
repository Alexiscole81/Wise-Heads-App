// Stripe tells us here when a payment or subscription changes. Set this URL up in the Stripe dashboard.
import Stripe from 'stripe';
import { admin, json } from './_lib.js';

export async function POST(request) {
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  let event;
  try {
    event = await stripe.webhooks.constructEventAsync(await request.text(), request.headers.get('stripe-signature'), process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    return json(400, { error: 'Bad signature' });
  }
  const db = admin();
  const now = new Date().toISOString();

  if (event.type === 'checkout.session.completed') {
    const s = event.data.object; const m = s.metadata || {};
    if (m.case_id) {
      const upd = { paid: true };
      if (m.kind === 'upgrade') Object.assign(upd, { converted: true, converted_at: now, cover_interest: true });
      await db.from('cases').update(upd).eq('id', m.case_id);
    }
    if (m.user_id && s.customer) await db.from('profiles').update({ stripe_customer: s.customer, ...(s.mode === 'subscription' ? { cover_active: true } : {}) }).eq('id', m.user_id);
  }
  if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
    const sub = event.data.object;
    const active = event.type !== 'customer.subscription.deleted' && ['active', 'trialing', 'past_due'].includes(sub.status);
    await db.from('profiles').update({ cover_active: active }).eq('stripe_customer', sub.customer);
  }
  return json(200, { received: true });
}
