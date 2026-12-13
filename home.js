// The full screen menu on every page. Its links live here, in one place, grouped under small gray
// headings; each page has an empty <div class="menu" id="menu"> that this fills in. It opens from
// the menu icon, and closes with the X, the Escape key, or picking a link.
const MENU = [
  { heading: 'For Creators', links: [
    ['Overview for Creators', 'creators.html'],
    ['Your Fit Profile', 'fit-profile.html'],
    ['Shop Your Posts', 'shop-your-posts.html'],
    ['Brand Partnerships', 'brand-partnerships.html'],
    ['Apply as a Founding Creator', 'index.html?role=creator#join'],
  ] },
  { heading: 'For Brands', links: [
    ['Overview for Brands', 'brands.html'],
    ['Creators of Every Size', 'every-size.html'],
    ['Founding Brand Partners', 'founding-brands.html'],
    ['Partner with Pivvy', 'index.html?role=brand#join'],
  ] },
  { heading: 'For Shoppers', links: [
    ['How Matching Works', 'matching.html'],
    ['Creators Built Like You', 'built-like-you.html'],
    ['Join the Waitlist', 'index.html?role=shopper#join'],
  ] },
  { heading: 'General', links: [
    ['Our Story', 'story.html'],
    ['Community Rules', 'rules.html'],
    ['Support', 'support.html'],
  ] },
];

const menu = document.getElementById('menu');
const menuOpen = document.getElementById('menu-open');
const here = location.pathname.split('/').pop() || 'index.html';

function el(tag, attrs, text) {
  const node = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([k, v]) => node.setAttribute(k, v));
  if (text) node.textContent = text;
  return node;
}

// The top of the menu: the logo and the X.
const head = el('div', { class: 'menu-head' });
const home = el('a', { class: 'brand', href: 'index.html', 'aria-label': 'Pivvy home' });
home.append(el('img', { class: 'brand-icon', src: 'images/logo.png?v=2', alt: '' }), el('img', { class: 'brand-word', src: 'images/pivvy-wordmark-black.png?v=1', alt: '' }));
const menuClose = el('button', { class: 'menu-close', type: 'button', 'aria-label': 'Close menu' });
head.append(home, menuClose);

// The groups, then one black JOIN PIVVY button to the form.
const groups = el('nav', { class: 'menu-groups', 'aria-label': 'Main' });
MENU.forEach((group) => {
  const section = el('div', { class: 'menu-group' });
  section.append(el('p', { class: 'menu-heading' }, group.heading));
  group.links.forEach(([text, href]) => {
    const link = el('a', { href }, text);
    if (href === here) link.setAttribute('aria-current', 'page');
    section.append(link);
  });
  groups.append(section);
});
const join = el('div', { class: 'menu-join' });
join.append(el('a', { class: 'button', href: 'index.html#join' }, 'Join Pivvy'));
menu.append(head, groups, join);

function setMenu(open) {
  menu.hidden = !open;
  menuOpen.setAttribute('aria-expanded', String(open));
  document.body.classList.toggle('menu-shown', open);
  (open ? menuClose : menuOpen).focus();
}

menuOpen.addEventListener('click', () => setMenu(true));
menuClose.addEventListener('click', () => setMenu(false));
menu.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setMenu(false)));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !menu.hidden) setMenu(false);
});
