// The Home page's join form, Get early access (0081_quick_join.sql): an email plus I'm a Creator or
// I'm a Shopper. The role decides the table, so it's saved with them: creators in
// creator_applications, shoppers in beta_signups. Picking I'm a Brand opens the brand application on
// its own page (partner.html). Shared parts (Supabase, bot checks) are in signup.js.
const THANKS = 'You’re on the list. Check your email.';
const form = document.getElementById('join-form');
const input = document.getElementById('join-email');
const agreeRow = document.getElementById('join-agree-row');
const agree = document.getElementById('join-agree');
const message = document.getElementById('join-message');
const button = form.querySelector('button[type=submit]');
const roles = document.getElementById('join-roles');

// What each role saves, and where, and its button.
const JOIN = {
  shopper: { table: 'beta_signups', row: (email) => ({ email }), button: 'Join the waitlist' },
  creator: { table: 'creator_applications', row: (email) => ({ email, agreed_rules: true }), button: 'Apply to Be a Creator' },
};
const PARTNER_PAGE = 'partner.html';

function role() {
  const picked = roles.querySelector('input[name=role]:checked');
  return picked ? picked.value : '';
}

// Creators confirm they're 18 or older and agree to the rules. Brands go to their own application.
function pickRole(value) {
  if (value === 'brand') {
    location.href = PARTNER_PAGE;
    return;
  }
  roles.querySelectorAll('input[name=role]').forEach((r) => { r.checked = r.value === value; });
  agreeRow.hidden = role() !== 'creator';
  // The form's button follows the role, and the hero's I'M A CREATOR or I'M A SHOPPER shows which
  // one is picked.
  button.textContent = (JOIN[role()] || JOIN.shopper).button;
  document.querySelectorAll('.hero-roles a').forEach((a) => a.classList.toggle('picked', a.dataset.role === role()));
}
roles.querySelectorAll('input[name=role]').forEach((r) => r.addEventListener('change', () => pickRole(r.value)));

// The hero's I'M A CREATOR and I'M A SHOPPER pick that role in the form (Creator scrolls to You show
// the fit first, Shopper straight to the form), and so does Apply to Be a Creator.
document.querySelectorAll('a[data-role]').forEach((a) => a.addEventListener('click', () => pickRole(a.dataset.role)));

// The menu's Apply to Be a Creator and Join the Waitlist come here with ?role=creator or shopper,
// and pick that role. Older links with ?role=brand go to the brand application.
const roleFromLink = new URLSearchParams(location.search).get('role');
if (roleFromLink === 'brand') location.replace(PARTNER_PAGE);
else if (JOIN[roleFromLink]) pickRole(roleFromLink);

function show(text, isError) {
  message.textContent = text;
  message.classList.toggle('error', !!isError);
}

function done() {
  form.reset();
  pickRole('');
  show(THANKS);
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
    done();
    return;
  }
  button.disabled = true;
  show('');
  try {
    const result = await addSignup(join.table, join.row(email));
    if (result === 'ok') done();
    else show(SIGNUP_ERRORS[result], true);
  } catch (e) {
    show(SIGNUP_ERRORS.offline, true);
  } finally {
    button.disabled = false;
  }
});
