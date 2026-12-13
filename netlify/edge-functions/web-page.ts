// getpivvy.com/@username: a Creator's or approved brand's public Pivvy page (December 2026).
//
// A small program Netlify runs for every /@username address. It asks Supabase for the page through
// the web_profile and web_posts functions (mobile/supabase/migrations/0082_web_pages.sql), which
// only answer for Creators and approved brands who turned on "Make my Pivvy link public", only while
// the owner has opened web pages, and only with their public posts. It never sees shoppers' data.
//
// Addresses:
//   /@username            the page (or "coming soon" while web pages are closed, or "This page
//                         isn't public")
//   /@username?before=... the next, older posts
//   /@username/photo.jpg  the profile photo, for link previews in texts and on social apps
//
// Photos stay in Supabase's private storage: the page gets short-lived signed links, which only work
// for photos of posts on a public page. Videos play from Mux. Shop buttons go through /go/
// (web-go.ts), which counts the tap. Not searchable on Google (noindex).

const SUPABASE_URL = 'https://vcmgnqhxerrbdcdkpgfi.supabase.co';
// The public key, the same one the website's forms use (forms.js). It can only do what the web_
// functions allow.
const SUPABASE_KEY = 'sb_publishable_XougXZvyG7jXKryZA-01Ww_fykRQ0V2';
const SITE = 'https://getpivvy.com';
// Where "Get matched with creators built like you." goes until app_store_url is set in Supabase.
const WAITLIST = SITE + '/#beta';
const POSTS_PER_PAGE = 24;
const PHOTO_LINK_SECONDS = 3600;
const LOGO = SITE + '/images/logo.png?v=2';
const ASSETS = 'v=1';

type Sizing = Record<string, unknown> & {
  height_in?: number; weight_lb?: number; section?: string;
  top_size?: string; bottom_letter_size?: string; bottom_number_size?: string;
  chest_in?: number; waist_in?: number; hips_in?: number; inseam_in?: number; shoulders_in?: number;
  shoe_size?: number; shoe_size_section?: string; shoe_width?: string;
};
type Item = {
  index: number; item_type: string | null; brand: string | null; item_name: string | null;
  size_worn: string | null; size_worn_width: string | null; fit_verdict: string | null; shop: boolean;
};
type Framing = { x: number; y: number; zoom: number; aspect: number };
type Post = {
  id: string; created_at: string; post_type: string; media_type: 'photos' | 'video';
  photo_paths: string[]; mux_playback_id: string | null; media_framing: Framing[] | null;
  caption: string | null; model_name: string | null; sizing: Sizing | null; items: Item[];
};
type Profile = {
  id: string; username: string; account_type: 'creator' | 'brand'; bio: string | null; link: string | null;
  avatar_path: string | null; founding_creator: boolean; brand_name: string | null; sizing: Sizing | null;
  post_count: number;
};
type WebProfile = { status: 'closed' | 'not_public' | 'public'; app_store_url: string | null; profile?: Profile };

// ---------- Supabase ----------

async function rpc<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${name} ${res.status}`);
  return res.json();
}

/** Short-lived links for private photos. Storage only signs the ones a public page may show. */
async function signPhotos(bucket: string, paths: string[]): Promise<Map<string, string>> {
  const links = new Map<string, string>();
  if (!paths.length) return links;
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/sign/${bucket}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expiresIn: PHOTO_LINK_SECONDS, paths }),
  });
  if (!res.ok) return links;
  for (const r of (await res.json()) as { path: string; signedURL: string | null }[]) {
    if (r.signedURL) links.set(r.path, `${SUPABASE_URL}/storage/v1${r.signedURL}`);
  }
  return links;
}

// ---------- Words, the same as the app ----------

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const FIT: Record<string, string> = { sized_up: 'Sized up', true_to_size: 'True to size', sized_down: 'Sized down' };
const WIDTH: Record<string, string> = { narrow: 'Narrow', regular: 'Regular', wide: 'Wide' };
const SECTION: Record<string, string> = { womens: "Women's", mens: "Men's" };

/** 66 -> 5'6" */
const height = (inches: number) => `${Math.floor(inches / 12)}'${Math.round(inches % 12)}"`;
const inches = (n: unknown) => (typeof n === 'number' ? `${n}"` : null);

function shoe(s: Sizing): string | null {
  if (s.shoe_size == null) return null;
  const section = SECTION[String(s.shoe_size_section ?? s.section ?? '')];
  return [`${section ? section + ' ' : ''}${s.shoe_size}`, s.shoe_width ? WIDTH[s.shoe_width] ?? s.shoe_width : null]
    .filter(Boolean)
    .join(', ');
}

/** The Body Specs list on a post, in the app's order. Only what's there. */
function specRows(s: Sizing): [string, string][] {
  const rows: [string, string | null][] = [
    ['Height', s.height_in != null ? height(s.height_in) : null],
    ['Tops', s.top_size ?? null],
    ['Bottoms', s.bottom_letter_size ?? null],
    ['Bottoms size', s.bottom_number_size || null],
    ['Chest / bust', inches(s.chest_in)],
    ['Waist', inches(s.waist_in)],
    ['Hips', inches(s.hips_in)],
    ['Inseam', inches(s.inseam_in)],
    ['Shoulders', inches(s.shoulders_in)],
    ['Shoes', shoe(s)],
    ['Weight', s.weight_lb != null ? `${s.weight_lb} lb` : null],
  ];
  return rows.filter((r): r is [string, string] => r[1] != null);
}

const sizeTag = (it: Item) =>
  it.size_worn ? `Size ${it.size_worn}${it.size_worn_width ? ' ' + (WIDTH[it.size_worn_width] ?? it.size_worn_width) : ''}` : null;

const itemTypes = (t: string | null) => (t ? t.split(' · ').filter(Boolean) : []);

// ---------- Framing (the same math as the app's lib/framing.ts, frame 4 wide by 5 tall) ----------

const FRAME_RATIO = 1.25;
function framedRect(f: Framing | undefined): { left: number; top: number; width: number; height: number } | null {
  if (!f || !(f.aspect > 0)) return null;
  const zoom = Math.min(4, Math.max(1, f.zoom || 1));
  const base = Math.max(1 / f.aspect, FRAME_RATIO);
  const w = f.aspect * base * zoom;
  const h = base * zoom;
  const x = Math.min(1, Math.max(0, f.x));
  const y = Math.min(1, Math.max(0, f.y));
  const left = Math.min(0, Math.max(1 - w, 0.5 - x * w));
  const top = Math.min(0, Math.max(FRAME_RATIO - h, FRAME_RATIO / 2 - y * h));
  // As parts of the frame's width and height.
  return { left: left * 100, top: (top / FRAME_RATIO) * 100, width: w * 100, height: (h / FRAME_RATIO) * 100 };
}

// ---------- The page ----------

class Styles {
  rules: string[] = [];
  /** A class that places one photo or video in its frame, or the plain centered fill. */
  frame(f: Framing | undefined): string {
    const r = framedRect(f);
    if (!r) return 'fill';
    const name = `m${this.rules.length}`;
    const n = (v: number) => Number(v.toFixed(3));
    this.rules.push(`.${name}{left:${n(r.left)}%;top:${n(r.top)}%;width:${n(r.width)}%;height:${n(r.height)}%}`);
    return `placed ${name}`;
  }
}

function media(post: Post, links: Map<string, string>, styles: Styles, label: string): string {
  const framing = Array.isArray(post.media_framing) ? post.media_framing : [];
  if (post.media_type === 'video' && post.mux_playback_id) {
    const id = encodeURIComponent(post.mux_playback_id);
    return `<div class="frame">
      <video class="${styles.frame(framing[0])}" muted loop playsinline preload="none"
        poster="https://image.mux.com/${id}/thumbnail.jpg?time=0&amp;width=720"
        data-src="https://stream.mux.com/${id}.m3u8" aria-label="${esc(label)}"></video>
      <button class="sound" type="button" aria-label="Turn sound on" aria-pressed="false"></button>
    </div>`;
  }
  const photos = post.photo_paths
    .map((path, i) => ({ src: links.get(path), i }))
    .filter((p): p is { src: string; i: number } => !!p.src);
  if (!photos.length) return `<div class="frame empty"></div>`;
  const slides = photos.map(
    (p, n) => `<div class="frame"><img class="${styles.frame(framing[p.i])}" src="${esc(p.src)}" ${n ? 'loading="lazy"' : ''}
      alt="${esc(photos.length > 1 ? `${label}, photo ${n + 1} of ${photos.length}` : label)}"></div>`,
  );
  if (slides.length === 1) return slides[0];
  return `<div class="carousel" tabindex="0" aria-label="${photos.length} photos">${slides.join('')}</div>
    <p class="count" aria-hidden="true"><span>1</span> / ${photos.length}</p>`;
}

function itemBlock(it: Item, postId: string, title: boolean): string {
  const tags = [sizeTag(it), it.fit_verdict ? FIT[it.fit_verdict] : null].filter(Boolean) as string[];
  const kicker = [it.brand, ...itemTypes(it.item_type)].filter(Boolean).join(' · ');
  return `<div class="item">
    ${title ? '' : kicker ? `<p class="kicker">${esc(kicker)}</p>` : ''}
    ${title ? '' : it.item_name ? `<p class="item-name">${esc(it.item_name)}</p>` : ''}
    ${tags.length || it.shop ? `<div class="tags">${tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}
      ${it.shop ? `<a class="shop" href="/go/${esc(postId)}/${it.index}" rel="nofollow noopener">Shop</a>` : ''}</div>` : ''}
  </div>`;
}

function postCard(post: Post, profile: Profile, links: Map<string, string>, styles: Styles): string {
  const items = post.items ?? [];
  const several = items.length > 1;
  const first = items[0];
  const caption = post.caption?.trim() || '';
  // The headline, like the app: the item name; or else a short caption (then not repeated); or else
  // "Recommended". Posts with several items use a short caption or "Recommended".
  const shortCaption = caption && caption.length <= 80 && !caption.includes('\n') ? caption : '';
  const headline = (!several && first?.item_name) || shortCaption || 'Recommended';
  const captionShown = headline === caption ? '' : caption;
  const kicker = several
    ? items.flatMap((i) => itemTypes(i.item_type)).filter((t, i, all) => all.indexOf(t) === i).join(' · ')
    : [first?.brand, ...itemTypes(first?.item_type ?? null)].filter(Boolean).join(' · ');
  const s = post.sizing;
  const who = profile.account_type === 'brand'
    ? ['Worn by ' + (post.model_name ?? 'model'), s?.height_in != null ? height(s.height_in) : null].filter(Boolean).join(' · ')
    : s?.height_in != null ? `Height ${height(s.height_in)}` : '';
  const rows = s ? specRows(s) : [];
  const label = [headline, first?.brand ? `by ${first.brand}` : ''].filter(Boolean).join(' ');

  return `<article class="post">
    ${media(post, links, styles, label)}
    <div class="info">
      <p class="kicker">${esc(kicker || 'Recommended')}</p>
      <h2 class="headline">${esc(headline)}</h2>
      ${who ? `<p class="who">${esc(who)}</p>` : ''}
      ${several ? items.map((it) => itemBlock(it, post.id, false)).join('') : first ? itemBlock(first, post.id, true) : ''}
      ${captionShown ? `<p class="caption">${esc(captionShown)}</p>` : ''}
      ${rows.length > 1 ? `<details class="specs"><summary>Body Specs</summary>
        <dl>${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></details>` : ''}
    </div>
  </article>`;
}

/** The measurements row under the bio (Creators): height always; the rest only with the switch. */
function measurementsRow(s: Sizing | null): string {
  if (!s) return '';
  const mens = s.section === 'mens';
  const body: [string, string | null][] = [
    ['Height', s.height_in != null ? height(s.height_in) : null],
    ['Weight', s.weight_lb != null ? `${s.weight_lb} lb` : null],
    [mens ? 'Chest' : 'Bust', inches(s.chest_in)],
    ['Waist', inches(s.waist_in)],
    ['Hips', inches(s.hips_in)],
    ['Inseam', inches(s.inseam_in)],
    ['Shoulders', inches(s.shoulders_in)],
    ['Shoe', s.shoe_size != null ? String(s.shoe_size) + (s.shoe_width ? ` (${WIDTH[s.shoe_width] ?? s.shoe_width})` : '') : null],
  ];
  const sizes: [string, string | null][] = [
    ['Tops', s.top_size ?? null],
    ['Bottoms', s.bottom_letter_size || s.bottom_number_size || null],
  ];
  const list = (rows: [string, string | null][]) =>
    rows.filter((r) => r[1] != null).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
  const b = list(body);
  const z = list(sizes);
  if (!b && !z) return '';
  return `<div class="measures">
    ${b ? `<div class="group"><p class="label">Measurements</p><dl>${b}</dl></div>` : ''}
    ${z ? `<div class="group"><p class="label">Usual sizes</p><dl>${z}</dl></div>` : ''}
  </div>`;
}

function linkText(url: string): string {
  try {
    const u = new URL(url);
    return (u.host.replace(/^www\./, '') + u.pathname.replace(/\/$/, '')).slice(0, 40);
  } catch {
    return url.slice(0, 40);
  }
}

function getMatched(appStoreUrl: string | null): string {
  return `<a class="button get-matched" href="${esc(appStoreUrl || WAITLIST)}">Get matched with creators built like you.</a>`;
}

type Meta = { title: string; description: string; image: string; url: string; type?: string };

function shell(meta: Meta, body: string, styleBlock: string): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <meta name="referrer" content="strict-origin-when-cross-origin">
  <title>${esc(meta.title)}</title>
  <meta name="description" content="${esc(meta.description)}">
  <link rel="canonical" href="${esc(meta.url)}">
  <meta property="og:site_name" content="Pivvy">
  <meta property="og:type" content="${esc(meta.type ?? 'website')}">
  <meta property="og:title" content="${esc(meta.title)}">
  <meta property="og:description" content="${esc(meta.description)}">
  <meta property="og:url" content="${esc(meta.url)}">
  <meta property="og:image" content="${esc(meta.image)}">
  <meta property="og:image:alt" content="${esc(meta.title)}">
  <meta name="twitter:card" content="summary">
  <meta name="twitter:title" content="${esc(meta.title)}">
  <meta name="twitter:description" content="${esc(meta.description)}">
  <meta name="twitter:image" content="${esc(meta.image)}">
  <link rel="icon" type="image/png" href="/images/favicon.png?v=2">
  <link rel="apple-touch-icon" href="/images/apple-touch-icon.png?v=2">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/style.css?v=6">
  <link rel="stylesheet" href="/web.css?${ASSETS}">
  ${styleBlock ? `<style>${styleBlock}</style>` : ''}
  <script src="/web.js?${ASSETS}" defer></script>
</head>
<body class="web-page">
  <header class="web-top">
    <a class="brand" href="${SITE}/" aria-label="Pivvy home">
      <img src="/images/logo.png?v=2" alt="">
      <img class="wordmark" src="/images/pivvy-wordmark-black.png?v=1" alt="">
    </a>
  </header>
  <main class="web-main">
${body}
  </main>
  <footer class="web-foot">
    <a href="${SITE}/">Pivvy</a>
    <a href="${SITE}/rules.html">Community Rules</a>
    <a href="https://fittap.github.io/privacy/">Privacy</a>
    <a href="${SITE}/support.html">Support</a>
  </footer>
</body>
</html>`;
}

function messagePage(heading: string, text: string, appStoreUrl: string | null, url: string): string {
  return shell(
    { title: 'Pivvy', description: 'Fashion, with the sizing. See how clothes fit on people built like you.', image: LOGO, url },
    `<section class="message-page">
      <h1>${esc(heading)}</h1>
      <p>${esc(text)}</p>
      ${getMatched(appStoreUrl)}
    </section>`,
    '',
  );
}

function profilePage(
  wp: WebProfile, profile: Profile, posts: Post[], links: Map<string, string>, avatar: string | undefined, url: string,
  olderLink: string | null,
): { html: string; styles: string } {
  const styles = new Styles();
  const brand = profile.account_type === 'brand';
  const name = brand ? profile.brand_name || '@' + profile.username : '@' + profile.username;
  const cards = posts.map((p) => postCard(p, profile, links, styles)).join('');
  const body = `
    ${getMatched(wp.app_store_url)}
    <p class="app-note">Matches and Find my size are in the Pivvy app, using your own measurements.</p>
    <section class="profile">
      ${avatar
        ? `<img class="avatar" src="${esc(avatar)}" alt="">`
        : `<div class="avatar initial" aria-hidden="true">${esc((profile.brand_name || profile.username).charAt(0).toUpperCase())}</div>`}
      <h1 class="name">${esc(name)}</h1>
      ${brand ? `<p class="handle"><span class="brand-badge">Brand</span> @${esc(profile.username)}</p>` : ''}
      ${profile.founding_creator && !brand ? `<p><span class="founding">Founding Creator</span></p>` : ''}
      ${profile.bio ? `<p class="bio">${esc(profile.bio)}</p>` : ''}
      ${profile.link && /^https:\/\//.test(profile.link)
        ? `<p class="link"><a href="${esc(profile.link)}" rel="nofollow noopener ugc" target="_blank">${esc(linkText(profile.link))}</a></p>` : ''}
      <p class="count-line">${profile.post_count} ${profile.post_count === 1 ? 'post' : 'posts'}</p>
      ${brand ? '' : measurementsRow(profile.sizing)}
    </section>
    <section class="posts" aria-label="Posts">
      ${cards || `<p class="empty-note">No posts yet.</p>`}
    </section>
    ${olderLink ? `<p class="older"><a class="button outline" href="${esc(olderLink)}">Older posts</a></p>` : ''}`;
  const description = profile.bio?.trim()
    ? profile.bio.trim().slice(0, 160)
    : `Outfits from ${name} on Pivvy, with the height and size worn.`;
  return {
    html: shell(
      {
        title: `${name} on Pivvy`,
        description,
        image: profile.avatar_path ? `${SITE}/@${profile.username}/photo.jpg` : LOGO,
        url,
        type: 'profile',
      },
      body,
      styles.rules.join(''),
    ),
    styles: styles.rules.join(''),
  };
}

// ---------- Responses ----------

async function sha256Base64(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

async function htmlResponse(html: string, status: number, styleBlock: string): Promise<Response> {
  // Only the site's own scripts run. The one small style block (where each photo sits in its frame)
  // is allowed by its exact fingerprint.
  const styleHash = styleBlock ? ` 'sha256-${await sha256Base64(styleBlock)}'` : '';
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    `style-src 'self' https://fonts.googleapis.com${styleHash}`,
    'font-src https://fonts.gstatic.com',
    `img-src 'self' ${SUPABASE_URL} https://image.mux.com`,
    "media-src 'self' blob: https://stream.mux.com https://*.mux.com",
    'connect-src https://stream.mux.com https://*.mux.com',
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    'upgrade-insecure-requests',
  ].join('; ');
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': csp,
      'X-Robots-Tag': 'noindex, nofollow',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      // Browsers always ask again; Netlify keeps a copy for 2 minutes, so a page that was just
      // switched on or off can take up to 2 minutes to change.
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'Netlify-CDN-Cache-Control': 'public, durable, max-age=120, stale-while-revalidate=60',
      'Netlify-Vary': 'query=before',
    },
  });
}

async function photoResponse(wp: WebProfile): Promise<Response> {
  const fallback = () =>
    new Response(null, { status: 302, headers: { Location: LOGO, 'Cache-Control': 'public, max-age=600' } });
  const path = wp.status === 'public' ? wp.profile?.avatar_path : null;
  if (!path) return fallback();
  const link = (await signPhotos('profile-photos', [path])).get(path);
  if (!link) return fallback();
  const img = await fetch(link);
  if (!img.ok || !img.body) return fallback();
  return new Response(img.body, {
    headers: {
      'Content-Type': img.headers.get('Content-Type') ?? 'image/jpeg',
      'X-Robots-Tag': 'noindex',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=3600',
      'Netlify-CDN-Cache-Control': 'public, durable, max-age=3600',
    },
  });
}

export default async (request: Request): Promise<Response> => {
  const url = new URL(request.url);
  const match = url.pathname.match(/^\/@([^/]+)(\/photo\.jpg)?\/?$/);
  let handle = '';
  try {
    handle = match ? decodeURIComponent(match[1]).toLowerCase() : '';
  } catch {
    handle = '';
  }
  const pageUrl = `${SITE}/@${handle}`;
  if (!/^[a-z0-9._]{3,20}$/.test(handle)) {
    return htmlResponse(messagePage("This page isn't public", 'Find creators built like you in the Pivvy app.', null, SITE), 404, '');
  }

  let wp: WebProfile;
  try {
    wp = await rpc<WebProfile>('web_profile', { handle });
  } catch {
    return htmlResponse(messagePage('Something went wrong', 'Please try again in a moment.', null, pageUrl), 503, '');
  }

  if (match?.[2]) return photoResponse(wp);

  if (wp.status === 'closed') {
    return htmlResponse(
      messagePage('Coming soon', 'Pivvy pages are almost here. See how clothes fit on people built like you.', wp.app_store_url, pageUrl),
      200, '',
    );
  }
  if (wp.status !== 'public' || !wp.profile) {
    return htmlResponse(messagePage("This page isn't public", 'Find creators built like you in the Pivvy app.', wp.app_store_url, pageUrl), 404, '');
  }

  const beforeParam = url.searchParams.get('before');
  const before = beforeParam && !Number.isNaN(Date.parse(beforeParam)) ? new Date(beforeParam).toISOString() : null;
  let posts: Post[] = [];
  try {
    posts = await rpc<Post[]>('web_posts', { handle, older_than: before, max_count: POSTS_PER_PAGE });
  } catch {
    posts = [];
  }

  const photoPaths = posts.flatMap((p) => (p.media_type === 'photos' ? p.photo_paths : []));
  const [links, avatars] = await Promise.all([
    signPhotos('post-photos', photoPaths),
    signPhotos('profile-photos', wp.profile.avatar_path ? [wp.profile.avatar_path] : []),
  ]);
  const last = posts[posts.length - 1];
  const older = posts.length === POSTS_PER_PAGE && last
    ? `/@${wp.profile.username}?before=${encodeURIComponent(last.created_at)}`
    : null;
  const page = profilePage(wp, wp.profile, posts, links, avatars.get(wp.profile.avatar_path ?? ''), pageUrl, older);
  return htmlResponse(page.html, 200, page.styles);
};

export const config = { path: '/@*', cache: 'manual' };
