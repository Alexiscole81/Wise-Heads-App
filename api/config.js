// Public settings the app needs at start-up. Never put secret keys here.
import { json } from './_lib.js';
export function GET() {
  return json(200, {
    url: process.env.SUPABASE_URL || null,
    anonKey: process.env.SUPABASE_ANON_KEY || null,
    ai: !!process.env.ANTHROPIC_API_KEY,
    payments: !!(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_CHECK && process.env.STRIPE_PRICE_COVER && process.env.STRIPE_WEBHOOK_SECRET)
  });
}
