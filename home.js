// The Home page's full screen menu. It opens from the menu icon, and closes with the X, the
// Escape key, or picking a link.
const menu = document.getElementById('menu');
const menuOpen = document.getElementById('menu-open');
const menuClose = document.getElementById('menu-close');

function setMenu(open) {
  menu.hidden = !open;
  menuOpen.setAttribute('aria-expanded', String(open));
  document.body.classList.toggle('menu-shown', open);
  (open ? menuClose : menuOpen).focus();
}

menuOpen.addEventListener('click', () => setMenu(true));
menuClose.addEventListener('click', () => setMenu(false));
menu.querySelectorAll('.menu-list a').forEach((a) => a.addEventListener('click', () => setMenu(false)));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !menu.hidden) setMenu(false);
});
