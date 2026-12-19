'use strict';

const $ = id => document.getElementById(id);
const drawer = $('drawer');
const toggle = $('menuToggle');
const more = $('moreToggle');
const motionOff = matchMedia('(prefers-reduced-motion: reduce)');
const navItems = document.querySelectorAll('.desktop [data-page], .desktop a');
for (const item of navItems) drawer.querySelector('nav').append(item.cloneNode(true));

function syncAccountLinks() {
  const signedIn = !$('signedOut') || $('signedOut').classList.contains('hidden');
  const current = signedIn ? $('signedIn') : $('signedOut');
  $('drawerAccount').replaceChildren(...Array.from(current.children, el => el.cloneNode(true)));
}
syncAccountLinks();

function setMore(open) {
  if (!more) return;
  more.setAttribute('aria-expanded', String(open));
  $('moreLinks').hidden = !open;
}
more?.addEventListener('click', () => setMore($('moreLinks').hidden));
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && more && !$('moreLinks').hidden) {
    setMore(false);
    more.focus();
  }
});
document.addEventListener('focusin', e => {
  if (!e.target.closest('.more')) setMore(false);
});
toggle.addEventListener('click', () => {
  toggle.setAttribute('aria-expanded', 'true');
  drawer.showModal();
});
drawer.addEventListener('close', () => toggle.setAttribute('aria-expanded', 'false'));
function closeMenu() {
  if (!drawer.open || drawer.classList.contains('closing')) return;
  if (motionOff.matches) return drawer.close();
  drawer.classList.add('closing');
  Promise.allSettled(drawer.getAnimations().map(a => a.finished)).then(() => {
    drawer.classList.remove('closing');
    drawer.close();
  });
}
$('closeDrawer').onclick = closeMenu;
drawer.oncancel = e => { e.preventDefault(); closeMenu(); };
drawer.onclick = e => { if (e.clientX < drawer.getBoundingClientRect().left) closeMenu(); };
matchMedia('(min-width:1080px)').onchange = () => { drawer.close(); setMore(false); };

const pageNames = new Map(Array.from(navItems, item => [item.dataset.page, item.textContent.trim()]));
// Admin pages keep the open section in the address, so it survives a refresh and can be bookmarked.
const isAdminSite = document.body.dataset.site === 'admin';
const hashPage = () => pageNames.has(location.hash.slice(1)) ? location.hash.slice(1) : null;

function showPage(id, options = {}, push = true) {
  if (!pageNames.has(id)) return;
  if (typeof allowPage === 'function' && !allowPage(id)) return;
  if (drawer.open) drawer.close();
  setMore(false);
  const section = $(id);
  for (const p of document.querySelectorAll('.page')) p.classList.toggle('active', p === section);
  for (const b of document.querySelectorAll('nav [data-page]')) {
    if (b.dataset.page === id) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  if (id === 'account' && options.mode) {
    $('mode').value = options.mode;
    $('mode').dispatchEvent(new Event('change'));
  }
  if (push && history.state?.id !== id) {
    history.pushState({id, subject: options.subject, mode: options.mode}, '', isAdminSite ? '#' + id : hashPage() ? location.pathname + location.search : undefined);
  }
  document.title = 'RIGHT MARK | ' + pageNames.get(id);
  window.scrollTo(0, 0);
  $('main').focus({preventScroll:true});
  // Pages use the same loader regardless of which link brought the student here.
  if (typeof loadPage === 'function') loadPage(id, options);
}
const firstPage = hashPage() || document.querySelector('.page.active').id;
history.replaceState({id:firstPage}, '');
for (const p of document.querySelectorAll('.page')) p.classList.toggle('active', p.id === firstPage);
for (const b of document.querySelectorAll('nav [data-page]')) {
  if (b.dataset.page === firstPage) b.setAttribute('aria-current', 'page');
  else b.removeAttribute('aria-current');
}
window.addEventListener('popstate', e => {
  const id = e.state?.id || hashPage();
  if (id) showPage(id, e.state || {}, false);
});
document.addEventListener('click', e => {
  const item = e.target.closest('[data-page]');
  if (!e.target.closest('.more')) setMore(false);
  if (!item || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  showPage(item.dataset.page, item.dataset);
});
const switches = document.querySelectorAll('.switch button');
for (const button of switches) button.addEventListener('click', () => {
  for (const el of switches) {
    el.setAttribute('aria-pressed', String(el === button));
    $(el.getAttribute('aria-controls')).hidden = el !== button;
  }
});
document.querySelectorAll('svg').forEach(svg => svg.setAttribute('aria-hidden','true'));
