'use strict';

// Shared by index.html, admin.html and analytics.html.
// Each page's own scripts provide onStart(connected), onSession(user, request) and clearSession().
let sb = null;
let currentUserId = null;
let sessionRequest = 0;
function safeText(tag, cls, value) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  el.textContent = value ?? '';
  return el;
}
function appendAction(host, label, action, cls = 'outline') {
  const button=document.createElement('button');button.type='button';button.className=cls;button.textContent=label;button.addEventListener('click',action);host.appendChild(button);return button;
}
async function updateSession() {
  const request = ++sessionRequest;
  if (!sb) return;
  const r = await sb.auth.getSession();
  if (request !== sessionRequest) return;
  const u = r.data.session?.user || null;
  if (currentUserId && currentUserId !== u?.id) clearSession();
  currentUserId = u?.id || null;
  await onSession(u, request);
}
async function signOut() {
  if (!sb) return;
  let r = await sb.auth.signOut();
  if (r.error) {
    $('connectStatus').textContent = r.error.message;
    return;
  }
  if (drawer.open) drawer.close();
  await updateSession();
  $('connectStatus').textContent = 'You have signed out.';
}
// Keep local navigation available while the deferred production dependencies load.
document.addEventListener('DOMContentLoaded', () => {
  $('year').textContent = new Date().getFullYear();
  const c = window.RIGHT_MARK_CONFIG;
  if (!window.supabase?.createClient || !c?.url || !c?.anonKey) {
    $('connectStatus').textContent = 'Study services offline';
    return onStart(false);
  }
  try {
    sb = window.supabase.createClient(c.url.trim(), c.anonKey.trim());
  } catch (e) {
    $('connectStatus').textContent = 'Supabase setup error: ' + e.message;
    return onStart(false);
  }
  onStart(true);
  updateSession();
  sb.auth.onAuthStateChange(() => setTimeout(updateSession, 0));
});
