// getpivvy.com/go/<post>/<item>: the Shop buttons on public pages (December 2026).
//
// Every Shop tap on a web page comes here first. It asks Supabase's web_open_product_link
// (mobile/supabase/migrations/0082_web_pages.sql), the same click tracking as the app: it saves the
// tap, marked as from the web, with the creator's credit, and sends back the brand's link with
// Pivvy's tracking (utm_content=web), or the brand's affiliate link. Then it sends the shopper there.
//
// Only this program can save web taps: it sends the secret click key, PIVVY_WEB_CLICK_KEY (Netlify,
// Project configuration, Environment variables), and Supabase keeps only a scrambled copy of it.
// Each visitor is a scrambled code made from their connection and the day, never stored here, so
// Supabase can count a repeat tap once without knowing who tapped. Link preview robots are sent to
// the home page without counting anything.

declare const Netlify: { env: { get(name: string): string | undefined } };

const SUPABASE_URL = 'https://vcmgnqhxerrbdcdkpgfi.supabase.co';
const SUPABASE_KEY = 'sb_publishable_XougXZvyG7jXKryZA-01Ww_fykRQ0V2';
const SITE = 'https://getpivvy.com';
const ROBOTS = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|whatsapp|telegram|discord|slack|skype|linkedin|pinterest/i;

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function go(location: string): Response {
  return new Response(null, {
    status: 302,
    headers: { Location: location, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' },
  });
}

/** Back to the page the tap came from (only pages on getpivvy.com), or the home page. */
function back(request: Request): Response {
  const from = request.headers.get('referer');
  return go(from && from.startsWith(SITE + '/@') ? from : SITE + '/');
}

export default async (request: Request, context: { ip?: string }): Promise<Response> => {
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
  const match = new URL(request.url).pathname.match(/^\/go\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/(\d{1,4})\/?$/i);
  if (!match) return go(SITE + '/');
  if (ROBOTS.test(request.headers.get('user-agent') ?? '')) return go(SITE + '/');

  const key = Netlify.env.get('PIVVY_WEB_CLICK_KEY');
  if (!key) return back(request);
  const day = new Date().toISOString().slice(0, 10);
  const visitor = await sha256Hex(`${key}|${context.ip ?? ''}|${day}`);

  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/web_open_product_link`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ post: match[1].toLowerCase(), item_index: Number(match[2]), visitor, web_key: key }),
    });
    const link = res.ok ? await res.json() : null;
    if (typeof link === 'string' && link.startsWith('https://')) return go(link);
  } catch {
    // Supabase couldn't be reached: back to the page.
  }
  return back(request);
};

export const config = { path: '/go/*' };
