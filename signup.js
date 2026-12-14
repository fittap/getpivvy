// What both sign up forms share: Home's join form (forms.js) and the brand application on
// partner.html (partner.js). Everyone goes on the waitlist (0080_waitlist.sql): shoppers in
// beta_signups, creators in creator_applications, brands in brand_waitlist. Each new row sends the
// emails (the website-signup Edge Function). The site can only add, never read; the list is in the
// Supabase dashboard, Table Editor (the waitlist view).
// This key is Supabase's publishable key, which is safe to show on a web page.
const SUPABASE_URL = 'https://vcmgnqhxerrbdcdkpgfi.supabase.co';
const SUPABASE_KEY = 'sb_publishable_XougXZvyG7jXKryZA-01Ww_fykRQ0V2';

// Basic bot protection. Bots fill in the hidden "company" box, or send the form faster than a
// person could type; they're shown the thank you without anything being saved. Supabase also
// allows only 5 sign ups an hour from one connection, and each email once.
const pageOpenedAt = Date.now();
function looksLikeABot(f) {
  return f.elements.company.value !== '' || Date.now() - pageOpenedAt < 2500;
}
async function tooManySignups(res) {
  if (res.status !== 400) return false;
  const body = await res.json().catch(() => ({}));
  return String(body.message || '').includes('PIVVY_TOO_MANY_SIGNUPS');
}
const TOO_MANY = 'Too many sign ups from this connection. Please try again in an hour.';

// Adds one row to a waitlist table. 409 means the email is already there, which counts as done.
async function addSignup(table, row) {
  const res = await fetch(SUPABASE_URL + '/rest/v1/' + table, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_KEY,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify(row),
  });
  if (res.ok || res.status === 409) return 'ok';
  return (await tooManySignups(res)) ? 'too-many' : 'error';
}
const SIGNUP_ERRORS = {
  'too-many': TOO_MANY,
  error: 'Something went wrong. Please try again in a moment.',
  offline: "Couldn't connect. Please check your internet and try again.",
};
