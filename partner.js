// The brand application on partner.html, Partner with Pivvy. (0086_brand_applications.sql): saved in
// brand_waitlist, which emails the brand "Thanks for reaching out to Pivvy" and their answers to
// hello@getpivvy.com (the website-signup Edge Function). After it's sent, the form is replaced by the
// thank you and the owner's Google Calendar booking page. Shared parts are in signup.js.
const brandForm = document.getElementById('brand-form');
const brandButton = brandForm.querySelector('button[type=submit]');
const title = document.getElementById('partner-title');
const lede = document.getElementById('partner-lede');
const message = document.getElementById('partner-message');
const booking = document.getElementById('brand-booking');
// The full calendar.google.com address: the short calendar.app.google link can't be shown inside a page.
const BOOKING_EMBED = 'https://calendar.google.com/calendar/appointments/schedules/AcZssZ1cy79-WZPVx_5K1jznS5F9LtqfGR-jjeFjfOfk7kGPKuzVBerkBnbMq1e5fd0c34nrQ5shJP_1?gv=true';

function show(text, isError) {
  message.textContent = text;
  message.classList.toggle('error', !!isError);
}

// After a brand applies: the thank you, with the booking calendar in place of the form.
function booked() {
  brandForm.reset();
  brandForm.hidden = true;
  title.innerHTML = 'Thanks, we got your <em>info.</em>';
  lede.textContent = 'The next step is a short call to show you how Pivvy works, learn more about your brand, and go over partnership options to get you set up. Pick a time below.';
  show('');
  document.getElementById('booking-frame').src = BOOKING_EMBED;
  booking.hidden = false;
  window.scrollTo({ top: 0, behavior: 'smooth' });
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
    const result = await addSignup('brand_waitlist', row);
    if (result === 'ok') booked();
    else show(SIGNUP_ERRORS[result], true);
  } catch (e) {
    show(SIGNUP_ERRORS.offline, true);
  } finally {
    brandButton.disabled = false;
  }
});
