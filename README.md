# getpivvy.com

The Pivvy website: plain HTML pages and one stylesheet, published for free on Netlify (it was GitHub Pages
until December 2026), plus two small Netlify programs for the public pages.

- index.html: Home, with the three screenshots and the Get early access form
- story.html, rules.html, terms.html, support.html: the other pages
- style.css: the look, the same colors and fonts as the app (mobile/src/lib/theme.ts)
- images/: the dress form logo (from the app icon) and the screenshots
- CNAME: left from GitHub Pages (Netlify ignores it)
- netlify.toml: Netlify's settings (no build step)
- netlify/edge-functions/web-page.ts: the public pages at getpivvy.com/@username (Creators and approved
  brands who made their Pivvy link public), with link previews
- netlify/edge-functions/web-go.ts: the Shop buttons on those pages, counted as web taps
- web.css, web.js, js/hls-1.5.17.min.js (the video player library, Apache-2.0), images/sound-*.svg: the
  public pages' look and videos

The one secret is PIVVY_WEB_CLICK_KEY, in Netlify (Project configuration, Environment variables). The
Supabase side is mobile/supabase/migrations/0082_web_pages.sql in the main repo.

Get early access emails are saved in Supabase, in the beta_signups table
(mobile/supabase/migrations/0041_beta_signups.sql). Read them in the Supabase dashboard, Table Editor.

The privacy policy is still its own site at https://fittap.github.io/privacy/.
