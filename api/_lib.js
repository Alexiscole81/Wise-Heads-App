// Shared helpers for the server functions. Files starting with _ are not routes.
import { createClient } from '@supabase/supabase-js';

// Reads a setting, treating the example values from .env.example as "not set".
export function env(name) {
  const v = String(process.env[name] || '').trim().replace(/^["']|["']$/g, '');
  if (!v || /^your-|your-project\.supabase\.co|\.\.\.$|^price_\.\.\.$/.test(v)) return '';
  return v;
}

export const admin = () => createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

export const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

// Works out who is calling from their Supabase sign-in token, with their role.
export async function caller(request) {
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const db = admin();
  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user) return null;
  const { data: profile } = await db.from('profiles').select('*').eq('id', data.user.id).maybeSingle();
  return { user: data.user, profile: profile || { role: 'owner' }, db };
}
export const staff = who => ['veteran', 'admin'].includes(who?.profile?.role);

// Pulls the first JSON object out of a model reply.
export function parseJSON(text) {
  const m = String(text || '').match(/\{[\s\S]*\}/);
  if (!m) throw new Error('No JSON in reply');
  return JSON.parse(m[0]);
}
export const TRADES = { plumbing: 'Plumbing', electrics: 'Electrics', mechanical: 'Mechanical', ac: 'A/C' };
export const SCOPE = ['Likely yours', 'Likely the block’s', 'Shared', 'Unclear'];
export const model = () => process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';
export const origin = request => process.env.APP_URL || new URL(request.url).origin;
