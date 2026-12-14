// The Home page's join form, Get early access, which puts everyone on the waitlist
// (0080_waitlist.sql, 0081_quick_join.sql): an email plus I'm a Creator, I'm a Brand, or I'm a
// Shopper. The role they pick decides the table, so it's saved with them: shoppers in beta_signups,
// creators in creator_applications, brands in brand_waitlist. Picking Brand shows the Partner with
// Pivvy application instead of the email box, and after it's sent, the owner's booking calendar.
// Each new row sends the waitlist email (brands: Thanks for reaching out to Pivvy) and the notes to
// support@ (brands: hello@) and zeha@getpivvy.com (the website-signup Edge Function). The site can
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
const roles = document.getElementById('join-roles');
const title = document.getElementById('join-title');
const lede = document.getElementById('join-lede');
const note = document.getElementById('join-note');

// Brands fill in the Partner with Pivvy application instead (0086_brand_applications.sql), then book
// a call on the owner's Google Calendar right here.
const brandForm = document.getElementById('brand-form');
const brandButton = brandForm.querySelector('button[type=submit]');
const booking = document.getElementById('brand-booking');
const BOOKING_EMBED = 'https://calendar.google.com/calendar/appointments/schedules/AcZssZ1cy79-WZPVx_5K1jznS5F9LtqfGR-jjeFjfOfk7kGPKuzVBerkBnbMq1e5fd0c34nrQ5shJP_1?gv=true';

// The heading and line for each step.
const HEADS = {
  join: ['Get <em>early access.</em>', 'Choose your role and enter your email.'],
  brand: ['Partner with <em>Pivvy.</em>', 'Fill out the form below and we’ll be in touch.'],
  booked: ['Thanks, we got your <em>info.</em>', 'The next step is a short call to show you how Pivvy works, learn more about your brand, and go over partnership options to get you set up. Pick a time below.'],
};
function setHead(which) {
  title.innerHTML = HEADS[which][0];
  lede.textContent = HEADS[which][1];
}

// What each role saves, and where, and its button and thank you.
const JOIN = {
  shopper: { table: 'beta_signups', row: (email) => ({ email }), button: 'Join the waitlist', thanks: THANKS },
  creator: { table: 'creator_applications', row: (email) => ({ email, agreed_rules: true }), button: 'Apply to Be a Creator', thanks: THANKS },
  brand: { table: 'brand_waitlist', button: 'Partner with Pivvy' },
};

function role() {
  const picked = roles.querySelector('input[name=role]:checked');
  return picked ? picked.value : '';
}

// Creators confirm they're 18 or older and agree to the rules. Brands get their own application.
function pickRole(value) {
  const choice = roles.querySelector('input[name=role][value="' + value + '"]');
  if (choice) choice.checked = true;
  const isBrand = role() === 'brand';
  agreeRow.hidden = role() !== 'creator';
  form.hidden = isBrand;
  brandForm.hidden = !isBrand;
  note.hidden = isBrand;
  setHead(isBrand ? 'brand' : 'join');
  if (message.classList.contains('error')) show('');
  // The form's button follows the role, and the hero's
  // I'M A CREATOR, I'M A BRAND, or I'M A SHOPPER shows which one is picked.
  button.textContent = (JOIN[role()] || JOIN.shopper).button;
  document.querySelectorAll('.hero-roles a').forEach((a) => a.classList.toggle('picked', a.dataset.role === role()));
}
roles.querySelectorAll('input[name=role]').forEach((r) => r.addEventListener('change', () => pickRole(r.value)));

// The hero's three roles pick that role in the form (Creator and Brand scroll to their own section
// first, Shopper straight to the form), and so do Apply to Be a Creator and Partner with Pivvy.
document.querySelectorAll('a[data-role]').forEach((a) => a.addEventListener('click', () => pickRole(a.dataset.role)));

// The menu's Apply to Be a Creator, Partner with Pivvy, and Join the Waitlist come here with
// ?role=creator, brand, or shopper, and pick that role.
const roleFromLink = new URLSearchParams(location.search).get('role');
if (JOIN[roleFromLink]) pickRole(roleFromLink);

function show(text, isError) {
  message.textContent = text;
  message.classList.toggle('error', !!isError);
}

function done(thanks) {
  form.reset();
  roles.querySelectorAll('input[name=role]').forEach((r) => { r.checked = false; });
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

// After a brand applies: the thank you, with the booking calendar in place of the form.
function booked() {
  brandForm.reset();
  roles.hidden = true;
  brandForm.hidden = true;
  setHead('booked');
  show('');
  document.getElementById('booking-frame').src = BOOKING_EMBED;
  booking.hidden = false;
  document.getElementById('join').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

brandForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const f = brandForm.elements;
  const value = (name) => f[name].value.trim();
  const row = {
    brand_name: value('brand_name'),
    website: value('website'),
    email: value('email').toLowerCase(),
    social: value('social') || null,
    sizes: value('sizes'),
    description: value('description'),
    heard_about: value('heard_about') || null,
  };
  if (!row.brand_name) return show('Please enter your brand name.', true);
  if (!/^\S+\.\S+$/.test(row.website)) return show('Please enter your brand website, like yourbrand.com.', true);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) return show('Please enter a valid email address.', true);
  if (!row.sizes) return show('Please enter the size range you carry.', true);
  if (!row.description) return show('Please tell us a little about your brand.', true);
  if (looksLikeABot(brandForm)) return booked();

  brandButton.disabled = true;
  show('');
  try {
    const res = await fetch(SUPABASE_URL + '/rest/v1/' + JOIN.brand.table, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(row),
    });
    // 409 means this email already applied, which is fine.
    if (res.ok || res.status === 409) {
      booked();
    } else if (await tooManySignups(res)) {
      show(TOO_MANY, true);
    } else {
      show('Something went wrong. Please try again in a moment.', true);
    }
  } catch (e) {
    show("Couldn't connect. Please check your internet and try again.", true);
  } finally {
    brandButton.disabled = false;
  }
});
