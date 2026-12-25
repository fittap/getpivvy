// getpivvy.com/visit: counts a visit to a public page (getpivvy.com/@username), December 2026.
//
// Each public page sends one small signal here when it opens in a browser (web.js). Netlify keeps a
// saved copy of each page for 2 minutes, so the page program (web-page.ts) doesn't run on every
// visit, and the signal is the only way to count them all. This asks Supabase's web_count_visit
// (mobile/supabase/migrations/0102_web_visits.sql) with the secret click key, like Shop taps
// (web-go.ts), so only this program can count visits.
//
// No personal information: Supabase only keeps daily totals per page. To count different visitors,
// it gets a scrambled code made from the visitor's connection, the day, and the secret key (never
// the IP address itself), kept for that day only. Robots and link previews aren't counted.

declare const Netlify: { env: { get(name: string): string | undefined } };

const SUPABASE_URL = 'https://vcmgnqhxerrbdcdkpgfi.supabase.co';
const SUPABASE_KEY = 'sb_publishable_XougXZvyG7jXKryZA-01Ww_fykRQ0V2';
const ROBOTS = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|whatsapp|telegram|discord|slack|skype|linkedin|pinterest|headless/i;

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const done = () => new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });

export default async (request: Request, context: { ip?: string }): Promise<Response> => {
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  if (ROBOTS.test(request.headers.get('user-agent') ?? '')) return done();
  // Only from Pivvy's own pages.
  const origin = request.headers.get('origin');
  if (origin && origin !== 'https://getpivvy.com') return done();

  let handle = '';
  try {
    handle = (await request.text()).trim().toLowerCase().slice(0, 40);
  } catch {
    return done();
  }
  if (!/^[a-z0-9._]{3,20}$/.test(handle)) return done();

  const key = Netlify.env.get('PIVVY_WEB_CLICK_KEY');
  if (!key) return done();
  // The day in Central time, the same day Supabase counts it under.
  const day = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  const visitor = await sha256Hex(`visit|${key}|${context.ip ?? ''}|${day}`);

  try {
    await fetch(`${SUPABASE_URL}/rest/v1/rpc/web_count_visit`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ handle, visitor, web_key: key }),
    });
  } catch {
    // Not counted this time; the page works the same.
  }
  return done();
};

export const config = { path: '/visit' };
