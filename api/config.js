// Public settings the app needs at start-up. Never put secret keys here.
import { json, env } from './_lib.js';
export function GET() {
  return json(200, {
    url: env('SUPABASE_URL') || null,
    anonKey: env('SUPABASE_ANON_KEY') || null,
    ai: !!(env('ANTHROPIC_API_KEY') && env('SUPABASE_SERVICE_ROLE_KEY')),
    payments: !!(env('STRIPE_SECRET_KEY') && env('STRIPE_PRICE_CHECK') && env('STRIPE_PRICE_COVER') && env('STRIPE_WEBHOOK_SECRET') && env('SUPABASE_SERVICE_ROLE_KEY'))
  });
}
