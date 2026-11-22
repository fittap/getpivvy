// The Home page forms, all three the waitlist (0080_waitlist.sql): the join box under the headline
// (email plus Shopper, Creator, or Brand; 0081_quick_join.sql), Become a Founding Creator, and the
// brand waitlist. Each saves to its own table: shoppers in beta_signups, creators in
// creator_applications, brands in brand_waitlist. The site can only add, never read; the list is in
// the Supabase dashboard, Table Editor (the waitlist view).
// This key is Supabase's publishable key, which is safe to show on a web page.
const SUPABASE_URL = 'https://vcmgnqhxerrbdcdkpgfi.supabase.co';
const SUPABASE_KEY = 'sb_publishable_XougXZvyG7jXKryZA-01Ww_fykRQ0V2';

// Basic bot protection for both forms. Bots fill in the hidden "company" box, or send the form
// faster than a person could type; they're shown the thank you without anything being saved.
// Supabase also allows only 5 sign ups an hour from one connection, and each email once.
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

const THANKS = 'You’re subscribed. Check your email and spam folder for your confirmation.';
const form = document.getElementById('join-form');
const input = document.getElementById('join-email');
const type = document.getElementById('join-type');
const agreeRow = document.getElementById('join-agree-row');
const agree = document.getElementById('join-agree');
const message = document.getElementById('join-message');
const button = form.querySelector('button');

// Creators confirm they're 18 or older and agree to the rules, like the full creator form.
type.addEventListener('change', () => { agreeRow.hidden = type.value !== 'creator'; });

// What each choice saves, and where.
const JOIN = {
  shopper: { table: 'beta_signups', row: (email) => ({ email }) },
  creator: { table: 'creator_applications', row: (email) => ({ email, agreed_rules: true }) },
  brand: { table: 'brand_waitlist', row: (email) => ({ email }) },
};

function show(text, isError) {
  message.textContent = text;
  message.classList.toggle('error', !!isError);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const email = input.value.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    show('Please enter a valid email address.', true);
    return;
  }
  if (type.value === 'creator' && !agree.checked) {
    show('Please confirm you’re 18 or older and agree to the Community Rules.', true);
    return;
  }
  const join = JOIN[type.value] || JOIN.shopper;
  if (looksLikeABot(form)) {
    form.reset();
    agreeRow.hidden = true;
    show(THANKS);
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
      form.reset();
      agreeRow.hidden = true;
      show(THANKS);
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

// Become a Founding Creator: saves the request in Supabase (the creator_applications table).
// Like the join box, the site can only add requests, never read them; they're in the
// Supabase dashboard, Table Editor, creator_applications.
const creatorForm = document.getElementById('creator-form');
const creatorEmail = document.getElementById('creator-email');
const creatorHandle = document.getElementById('creator-handle');
const creatorAgree = document.getElementById('creator-agree');
const creatorMessage = document.getElementById('creator-message');
const creatorButton = creatorForm.querySelector('button');

function showCreator(text, isError) {
  creatorMessage.textContent = text;
  creatorMessage.classList.toggle('error', !!isError);
}

// Accepts "@name", "name", or a pasted profile link, and keeps just the username.
function cleanHandle(text) {
  return text.trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^(www\.)?(instagram\.com|tiktok\.com)\//i, '')
    .replace(/^@/, '')
    .replace(/[/?].*$/, '');
}

creatorForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const email = creatorEmail.value.trim().toLowerCase();
  const handle = cleanHandle(creatorHandle.value);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showCreator('Please enter a valid email address.', true);
    return;
  }
  if (!/^[A-Za-z0-9._]{1,30}$/.test(handle)) {
    showCreator('Please enter your Instagram or TikTok handle, like @yourname.', true);
    return;
  }
  if (!creatorAgree.checked) {
    showCreator('Please confirm you’re 18 or older and agree to the Community Rules.', true);
    return;
  }
  if (looksLikeABot(creatorForm)) {
    creatorForm.reset();
    showCreator(THANKS);
    return;
  }
  creatorButton.disabled = true;
  showCreator('');
  try {
    const res = await fetch(SUPABASE_URL + '/rest/v1/creator_applications', {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({ email, handle, agreed_rules: true }),
    });
    // 409 means this email already asked, which is fine.
    if (res.ok || res.status === 409) {
      creatorForm.reset();
      showCreator(THANKS);
    } else if (await tooManySignups(res)) {
      showCreator(TOO_MANY, true);
    } else {
      showCreator('Something went wrong. Please try again in a moment.', true);
    }
  } catch (e) {
    showCreator("Couldn't connect. Please check your internet and try again.", true);
  } finally {
    creatorButton.disabled = false;
  }
});

// Join the brand waitlist: saves the brand in Supabase (the brand_waitlist table). Like the other
// forms, the site can only add brands, never read them; they're in the Supabase dashboard, Table
// Editor, brand_waitlist, and the owner gets an email at support@getpivvy.com about each one.
const brandForm = document.getElementById('brand-form');
const brandName = document.getElementById('brand-name');
const brandEmail = document.getElementById('brand-email');
const brandWebsite = document.getElementById('brand-website');
const brandSizes = document.getElementById('brand-sizes');
const brandMessage = document.getElementById('brand-message');
const brandButton = brandForm.querySelector('button');

function showBrand(text, isError) {
  brandMessage.textContent = text;
  brandMessage.classList.toggle('error', !!isError);
}

brandForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const brand_name = brandName.value.trim();
  const email = brandEmail.value.trim().toLowerCase();
  const website = brandWebsite.value.trim();
  const sizes = brandSizes.value.trim();
  if (!brand_name) {
    showBrand('Please enter your brand name.', true);
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showBrand('Please enter a valid email address.', true);
    return;
  }
  if (!/^\S{2,200}$/.test(website)) {
    showBrand('Please enter your website or Instagram, like yourbrand.com or @yourbrand.', true);
    return;
  }
  if (!sizes) {
    showBrand('Please enter the sizes you carry, like XS to 3X.', true);
    return;
  }
  if (looksLikeABot(brandForm)) {
    brandForm.reset();
    showBrand(THANKS);
    return;
  }
  brandButton.disabled = true;
  showBrand('');
  try {
    const res = await fetch(SUPABASE_URL + '/rest/v1/brand_waitlist', {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({ brand_name, email, website, sizes }),
    });
    // 409 means this email is already on the waitlist, which is fine.
    if (res.ok || res.status === 409) {
      brandForm.reset();
      showBrand(THANKS);
    } else if (await tooManySignups(res)) {
      showBrand(TOO_MANY, true);
    } else {
      showBrand('Something went wrong. Please try again in a moment.', true);
    }
  } catch (e) {
    showBrand("Couldn't connect. Please check your internet and try again.", true);
  } finally {
    brandButton.disabled = false;
  }
});
