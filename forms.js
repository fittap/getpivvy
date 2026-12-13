// The Home page's join form, Get early access, which puts everyone on the waitlist
// (0080_waitlist.sql, 0081_quick_join.sql): an email plus I'm a Creator, I'm a Brand, or I'm a
// Shopper. The role they pick decides the table, so it's saved with them: shoppers in beta_signups,
// creators in creator_applications, brands in brand_waitlist. Each new row sends the waitlist email
// and the notes to support@ and zeha@getpivvy.com (the website-signup Edge Function). The site can
// only add, never read; the list is in the Supabase dashboard, Table Editor (the waitlist view).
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

const THANKS = 'You’re on the list. Check your email.';
const form = document.getElementById('join-form');
const input = document.getElementById('join-email');
const agreeRow = document.getElementById('join-agree-row');
const agree = document.getElementById('join-agree');
const message = document.getElementById('join-message');
const button = form.querySelector('button[type=submit]');

// What each role saves, and where, and its button and thank you.
const JOIN = {
  shopper: { table: 'beta_signups', row: (email) => ({ email }), button: 'Join the waitlist', thanks: THANKS },
  creator: { table: 'creator_applications', row: (email) => ({ email, agreed_rules: true }), button: 'Apply as a Founding Creator', thanks: THANKS },
  brand: { table: 'brand_waitlist', row: (email) => ({ email }), button: 'Partner with Pivvy', thanks: 'Thanks for reaching out. We’ll be in touch soon.' },
};

function role() {
  const picked = form.querySelector('input[name=role]:checked');
  return picked ? picked.value : '';
}

// Creators confirm they're 18 or older and agree to the rules.
function pickRole(value) {
  const choice = form.querySelector('input[name=role][value="' + value + '"]');
  if (choice) choice.checked = true;
  agreeRow.hidden = role() !== 'creator';
  // The form's button follows the role, and the hero's
  // I'M A CREATOR, I'M A BRAND, or I'M A SHOPPER shows which one is picked.
  button.textContent = (JOIN[role()] || JOIN.shopper).button;
  document.querySelectorAll('.hero-roles a').forEach((a) => a.classList.toggle('picked', a.dataset.role === role()));
}
form.querySelectorAll('input[name=role]').forEach((r) => r.addEventListener('change', () => pickRole(r.value)));

// The hero's three roles pick that role in the form (Creator and Brand scroll to their own section
// first, Shopper straight to the form), and so do Become a Founding Creator and Partner with Pivvy.
document.querySelectorAll('a[data-role]').forEach((a) => a.addEventListener('click', () => pickRole(a.dataset.role)));

// The menu's Apply as a Founding Creator, Partner with Pivvy, and Join the Waitlist come here with
// ?role=creator, brand, or shopper, and pick that role.
const roleFromLink = new URLSearchParams(location.search).get('role');
if (JOIN[roleFromLink]) pickRole(roleFromLink);

function show(text, isError) {
  message.textContent = text;
  message.classList.toggle('error', !!isError);
}

function done(thanks) {
  form.reset();
  pickRole('');
  show(thanks);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const email = input.value.trim().toLowerCase();
  const join = JOIN[role()];
  if (!join) {
    show('Please choose Creator, Brand, or Shopper.', true);
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    show('Please enter a valid email address.', true);
    return;
  }
  if (role() === 'creator' && !agree.checked) {
    show('Please confirm you’re 18 or older and agree to the Community Rules.', true);
    return;
  }
  if (looksLikeABot(form)) {
    done(join.thanks);
    return;
  }
  button.disabled = true;
  show('');
  try {
    const res = await fetch(SUPABASE_URL + '/rest/v1/' + join.table, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(join.row(email)),
    });
    // 409 means the email is already on the list, which is fine.
    if (res.ok || res.status === 409) {
      done(join.thanks);
    } else if (await tooManySignups(res)) {
      show(TOO_MANY, true);
    } else {
      show('Something went wrong. Please try again in a moment.', true);
    }
  } catch (e) {
    show("Couldn't connect. Please check your internet and try again.", true);
  } finally {
    button.disabled = false;
  }
});
