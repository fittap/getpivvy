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
// (web-go.ts), which counts the tap. Each post with a product link has a shopping bag that opens
// Shop this post, like the app (web.js). Each visit is counted through /visit (web-visit.ts), as daily
// totals with no personal information. Not searchable on Google (noindex).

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
const ASSETS = 'v=5';

type Sizing = Record<string, unknown> & {
  height_in?: number; weight_lb?: number; section?: string;
  top_size?: string; bottom_letter_size?: string; bottom_number_size?: string;
  chest_in?: number; waist_in?: number; hips_in?: number; inseam_in?: number; shoulders_in?: number;
  shoe_size?: number; shoe_size_section?: string; shoe_width?: string;
};
type Item = {
  index: number; item_type: string | null; brand: string | null; item_name: string | null;
  size_worn: string | null; size_worn_width: string | null; fit_verdict: string | null; shop: boolean;
  // The item's own photo (Change photo in the app, or the store's photo copied when the link was read).
  photo_path?: string | null;
  // The store's own photo of the product, found by the daily job, for items without their own.
  store_photo?: string | null;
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

const WIDTH: Record<string, string> = { narrow: 'Narrow', regular: 'Regular', wide: 'Wide' };

/** 66 -> 5'6" */
const height = (inches: number) => `${Math.floor(inches / 12)}'${Math.round(inches % 12)}"`;
const inches = (n: unknown) => (typeof n === 'number' ? `${n}"` : null);


/** The Body Specs list on a post, in the app's order. Only what's there. */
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

/** The photos or video, with `overlay` (the shopping bag) in the frame's bottom right corner. */
function media(post: Post, links: Map<string, string>, styles: Styles, label: string, overlay: string): string {
  const [frame, count] = mediaParts(post, links, styles, label);
  return `<div class="media${post.media_type === 'video' ? ' is-video' : ''}">${frame}${overlay}</div>${count}`;
}

function mediaParts(post: Post, links: Map<string, string>, styles: Styles, label: string): [string, string] {
  // Every post fills its 4:5 frame without stretching, cropped evenly from the center (December
  // 2026), like the app: the poster's saved framing isn't used, so each one is the plain centered fill.
  const framing: Framing[] = [];
  if (post.media_type === 'video' && post.mux_playback_id) {
    const id = encodeURIComponent(post.mux_playback_id);
    return [`<div class="frame">
      <video class="${styles.frame(framing[0])}" muted loop playsinline preload="none"
        poster="https://image.mux.com/${id}/thumbnail.jpg?time=0&amp;width=720"
        data-src="https://stream.mux.com/${id}.m3u8" aria-label="${esc(label)}"></video>
      <button class="sound" type="button" aria-label="Turn sound on" aria-pressed="false"></button>
    </div>`, ''];
  }
  const photos = post.photo_paths
    .map((path, i) => ({ src: links.get(path), i }))
    .filter((p): p is { src: string; i: number } => !!p.src);
  if (!photos.length) return [`<div class="frame empty"></div>`, ''];
  const slides = photos.map(
    (p, n) => `<div class="frame"><img class="${styles.frame(framing[p.i])}" src="${esc(p.src)}" ${n ? 'loading="lazy"' : ''}
      alt="${esc(photos.length > 1 ? `${label}, photo ${n + 1} of ${photos.length}` : label)}"></div>`,
  );
  if (slides.length === 1) return [slides[0], ''];
  return [`<div class="carousel" tabindex="0" aria-label="${photos.length} photos">${slides.join('')}</div>`,
    `<p class="count" aria-hidden="true"><span>1</span> / ${photos.length}</p>`];
}

// ---------- Shop this post (like the app's, components/ProductsSheet.tsx) ----------

const BAG_ICON = `<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" fill="none" stroke="currentColor"
  stroke-width="1.7" stroke-linejoin="round"><path d="M5 8h14l-1 12H6L5 8Z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/></svg>`;
const ARROW_ICON = `<svg class="shop-arrow" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none"
  stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>`;

/** An item's pictures, best first: its own photo (Change photo, or copied from the store), then the store's. */
function itemPictures(it: Item, links: Map<string, string>): string[] {
  const own = it.photo_path ? links.get(it.photo_path) : undefined;
  return [own, it.store_photo ?? undefined].filter((u): u is string => !!u && u.startsWith('https://'));
}

/** The pictures to try if the first one doesn't load (web.js moves on to the next). */
function nextPictures(next: string[]): string {
  return next.length ? `data-next="${esc(next.join(' '))}"` : '';
}

/** The post's own picture, the last choice: its first photo, or the video's first frame. */
function postPicture(post: Post, links: Map<string, string>): string | undefined {
  if (post.media_type === 'video') {
    return post.mux_playback_id ? `https://image.mux.com/${encodeURIComponent(post.mux_playback_id)}/thumbnail.jpg?time=0&width=360` : undefined;
  }
  return post.photo_paths.map((p) => links.get(p)).find((u): u is string => !!u);
}

/**
 * Every product on the post once, like the app: pieces with the same brand and name (an older set
 * saved as a Top and Pants) are one product, opened through the first piece's Shop link.
 */
function sheetRows(items: Item[]): { item: Item; pieces: Item[] }[] {
  const rows: { item: Item; pieces: Item[] }[] = [];
  const byKey = new Map<string, Item[]>();
  for (const it of items) {
    const key = it.brand || it.item_name ? `${it.brand ?? ''}|${it.item_name ?? ''}` : null;
    const same = key ? byKey.get(key) : undefined;
    if (same) {
      same.push(it);
      continue;
    }
    const pieces = [it];
    if (key) byKey.set(key, pieces);
    rows.push({ item: it, pieces });
  }
  return rows;
}

const sheetId = (post: Post) => `shop-${post.id}`;
const hasShop = (post: Post) => (post.items ?? []).some((i) => i.shop);

/** The shopping bag in the photo's or video's bottom right corner, like the app, on posts with a link. */
function shopBag(post: Post): string {
  if (!hasShop(post)) return '';
  return `<button class="bag" type="button" data-sheet="${esc(sheetId(post))}" aria-haspopup="dialog"
    aria-label="Shop this post">${BAG_ICON}</button>`;
}

/**
 * Shop this post, like the app: a sheet that slides up from the bottom over the dimmed page, with a
 * drag handle and an X (web.js moves it). It lists each item with a link: its picture (its own photo,
 * else the store's, else the post's own), the brand in bold, the item name, and an arrow; tapping a
 * row opens the store through /go/ (the tap is counted). Any number of items; the list scrolls.
 */
function shopSheet(post: Post, links: Map<string, string>): string {
  const items = post.items ?? [];
  if (!hasShop(post)) return '';
  const id = sheetId(post);
  const fallback = postPicture(post, links);
  const rows = sheetRows(items.filter((i) => i.shop)).map(({ item }) => {
    const pictures = [...itemPictures(item, links), ...(fallback ? [fallback] : [])];
    const [picture, ...next] = pictures;
    const thumb = picture
      ? `<span class="shop-thumb"><img src="${esc(picture)}" ${nextPictures(next)} data-brand="${esc(item.brand ?? '')}" loading="lazy" alt=""></span>`
      : `<span class="shop-thumb empty">${esc(item.brand ?? '')}</span>`;
    const words = `<span class="shop-words">
        ${item.brand ? `<span class="shop-brand">${esc(item.brand)}</span>` : ''}
        ${item.item_name ? `<span class="shop-name">${esc(item.item_name)}</span>` : ''}
      </span>`;
    return `<li><a class="shop-row" href="/go/${esc(post.id)}/${item.index}" rel="nofollow noopener">${thumb}${words}${ARROW_ICON}</a></li>`;
  });
  return `<dialog class="shop-sheet" id="${esc(id)}" aria-labelledby="${esc(id)}-title">
      <div class="sheet-dim" aria-hidden="true"></div>
      <div class="sheet-inner">
        <div class="sheet-handle" aria-hidden="true"></div>
        <div class="sheet-head">
          <h2 class="sheet-title" id="${esc(id)}-title">Shop this post</h2>
          <button class="sheet-close" type="button" aria-label="Close">✕</button>
        </div>
        <ul class="shop-list">${rows.join('')}</ul>
      </div>
    </dialog>`;
}

/**
 * The name strip under the photo or video, like the app: the round profile photo, the name (the
 * @username; the model's name on brand posts), and the body line on one row: 5'6" | BUST 34" |
 * WAIST 28" | HIPS 38" (only what the post's sizing shows; measurements only with the switch on).
 */
function nameStrip(post: Post, profile: Profile, avatar: string | undefined): string {
  const s = post.sizing;
  const brand = profile.account_type === 'brand';
  const name = brand ? post.model_name || profile.brand_name || profile.username : '@' + profile.username;
  const body = s
    ? [
        s.height_in != null ? height(s.height_in) : null,
        s.chest_in != null ? `${s.section === 'mens' ? 'Chest' : 'Bust'} ${inches(s.chest_in)}` : null,
        s.waist_in != null ? `Waist ${inches(s.waist_in)}` : null,
        s.hips_in != null ? `Hips ${inches(s.hips_in)}` : null,
      ].filter((x): x is string => !!x)
    : [];
  const initial = (brand ? profile.brand_name || profile.username : profile.username).charAt(0).toUpperCase();
  return `<div class="strip">
      ${avatar ? `<img class="strip-avatar" src="${esc(avatar)}" alt="">` : `<span class="strip-avatar initial" aria-hidden="true">${esc(initial)}</span>`}
      <div class="strip-words">
        <p class="strip-name">${esc(name)}</p>
        ${body.length ? `<p class="strip-body">${body.map((b) => `<span>${esc(b)}</span>`).join('<span class="bar" aria-hidden="true">|</span>')}</p>` : ''}
      </div>
    </div>`;
}

/** A post, like the app's: the photos or video with the bag, then only the name strip. */
function postCard(post: Post, profile: Profile, links: Map<string, string>, styles: Styles, avatar: string | undefined): string {
  const first = post.items?.[0];
  // Read aloud for the photo or video only (nothing about it shows as words on the page).
  const label = [first?.item_name || post.caption?.trim() || 'A post', first?.brand ? `by ${first.brand}` : ''].filter(Boolean).join(' ');
  return `<article class="post">
    ${media(post, links, styles, label, shopBag(post))}
    ${nameStrip(post, profile, avatar)}
    ${shopSheet(post, links)}
  </article>`;
}

/**
 * The measurements card under the username (Creators), the app's own layout (MeasurementsCard in
 * the app's components/ProfileParts.tsx): one rounded card in one row, MEASUREMENTS with Height,
 * Weight, Bust (Chest on men's), Waist, Hips, Inseam, Shoulders, and Shoe (its width under it, like
 * (Wide)) with thin lines between, then a thin line and USUAL SIZES with Tops and Bottoms. Only
 * what's there: height always; the rest only with the measurements switch (weight only with Show my
 * weight). Each side's width follows how many items it has, and the words shrink on small phones
 * instead of being cut off or scrolling sideways.
 */
function measurementsRow(s: Sizing | null): string {
  if (!s) return '';
  type Cell = { label: string; value: string | null; note?: string };
  const body: Cell[] = [
    { label: 'Height', value: s.height_in != null ? height(s.height_in) : null },
    { label: 'Weight', value: s.weight_lb != null ? `${s.weight_lb} lb` : null },
    { label: s.section === 'mens' ? 'Chest' : 'Bust', value: inches(s.chest_in) },
    { label: 'Waist', value: inches(s.waist_in) },
    { label: 'Hips', value: inches(s.hips_in) },
    { label: 'Inseam', value: inches(s.inseam_in) },
    { label: 'Shoulders', value: inches(s.shoulders_in) },
    {
      label: 'Shoe',
      value: s.shoe_size != null ? String(s.shoe_size) : null,
      note: s.shoe_width ? `(${WIDTH[s.shoe_width] ?? s.shoe_width})` : undefined,
    },
  ].filter((c) => c.value != null);
  const usual: Cell[] = [
    { label: 'Tops', value: s.top_size ?? null },
    { label: 'Bottoms', value: s.bottom_letter_size || s.bottom_number_size || null },
  ].filter((c) => c.value != null);
  if (!body.length && !usual.length) return '';
  const cells = (list: Cell[]) =>
    list
      .map((c, i) => `${i ? '<span class="m-line" aria-hidden="true"></span>' : ''}<div class="m-cell">
        <span class="m-label">${esc(c.label)}</span><span class="m-value">${esc(c.value ?? '')}</span>${c.note ? `<span class="m-note">${esc(c.note)}</span>` : ''}
      </div>`)
      .join('');
  // Each side's width (the page's security rules allow no inline styles, so a class per width).
  const part = (title: string, list: Cell[], grow: string) =>
    `<div class="m-part ${grow}">
      <p class="m-title">${esc(title)}</p>
      ${list.length ? `<div class="m-cells">${cells(list)}</div>` : '<p class="m-label">None yet</p>'}
    </div>`;
  return `<div class="measures">
    ${part('Measurements', body, `m-grow-${Math.max(body.length, 2)}`)}
    ${usual.length ? `<span class="m-divider" aria-hidden="true"></span>${part('Usual sizes', usual, `m-usual-${usual.length}`)}` : ''}
  </div>`;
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
  <link href="https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500&family=Playfair+Display:ital@1&display=swap" rel="stylesheet">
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
  const cards = posts.map((p) => postCard(p, profile, links, styles, avatar)).join('');
  const body = `
    ${getMatched(wp.app_store_url)}
    <p class="app-note">Matches and Find my size are in the Pivvy app, using your own measurements.</p>
    <section class="profile" data-visit="${esc(profile.username)}">
      ${avatar
        ? `<img class="avatar" src="${esc(avatar)}" alt="">`
        : `<div class="avatar initial" aria-hidden="true">${esc((profile.brand_name || profile.username).charAt(0).toUpperCase())}</div>`}
      <h1 class="name">${esc(name)}</h1>
      ${brand ? `<p class="handle"><span class="brand-badge">Brand</span> @${esc(profile.username)}</p>` : ''}
      ${/* No bio, link, or post count on web pages (December 2026); they stay in the app. */ ''}
      ${brand ? '' : measurementsRow(profile.sizing)}
    </section>
    <section class="posts" aria-label="Posts">
      ${cards || `<p class="empty-note">No posts yet.</p>`}
    </section>
    ${olderLink ? `<p class="older"><a class="button outline" href="${esc(olderLink)}">Older posts</a></p>` : ''}`;
  const description = `Outfits from ${name} on Pivvy, with the height and size worn.`;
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
    // Store photos in Shop this post load from each store's own website.
    `img-src 'self' ${SUPABASE_URL} https://image.mux.com https:`,
    "media-src 'self' blob: https://stream.mux.com https://*.mux.com",
    // 'self': the visit signal (web-visit.ts).
    "connect-src 'self' https://stream.mux.com https://*.mux.com",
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
  // Item photos are kept with profile photos (in the creator's own folder).
  const itemPhotoPaths = posts.flatMap((p) => (p.items ?? []).map((i) => i.photo_path).filter((x): x is string => !!x));
  const [links, avatars] = await Promise.all([
    signPhotos('post-photos', photoPaths),
    signPhotos('profile-photos', [...(wp.profile.avatar_path ? [wp.profile.avatar_path] : []), ...itemPhotoPaths]),
  ]);
  for (const path of itemPhotoPaths) {
    const link = avatars.get(path);
    if (link) links.set(path, link);
  }
  const last = posts[posts.length - 1];
  const older = posts.length === POSTS_PER_PAGE && last
    ? `/@${wp.profile.username}?before=${encodeURIComponent(last.created_at)}`
    : null;
  const page = profilePage(wp, wp.profile, posts, links, avatars.get(wp.profile.avatar_path ?? ''), pageUrl, older);
  return htmlResponse(page.html, 200, page.styles);
};

export const config = { path: '/@*', cache: 'manual' };
