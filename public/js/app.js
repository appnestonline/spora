/* Spora - boot: theme, language, login, navigation, service worker. */

import { $, S, api, render, go, onAuthLost, store, toast, loadBoot, icon, t } from './ui.js';
import { setLang, lang, applyStatic } from './i18n.js';
import './shelf.js';
import './item.js';
import './catalog.js';
import './inventory.js';
import './labels.js';
import './settings.js';

// nav icons come from the one icon set in ui.js
document.querySelectorAll('[data-ico]').forEach((a) => a.prepend(icon(a.dataset.ico, a.classList.contains('bnav-scan') ? 28 : 22)));

/* ---------------------------------------------------------------- theme & language */

function effectiveTheme() {
  const th = store.get('theme');
  if (th === 'light' || th === 'dark') return th;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function applyTheme() {
  const th = store.get('theme');
  if (th === 'light' || th === 'dark') document.documentElement.dataset.theme = th;
  else delete document.documentElement.dataset.theme;
  const eff = effectiveTheme();
  $('theme-light').classList.toggle('on', eff === 'light');
  $('theme-dark').classList.toggle('on', eff === 'dark');
  const meta = document.querySelector('meta[name="theme-color"]:not([media])');
  if (meta) meta.content = eff === 'dark' ? '#15110d' : '#f7f5f2';
}
function applyLang() {
  document.documentElement.lang = lang();
  $('lang-hr').classList.toggle('on', lang() === 'hr');
  $('lang-en').classList.toggle('on', lang() === 'en');
  applyStatic();
}

$('theme-light').addEventListener('click', () => { store.set('theme', 'light'); applyTheme(); });
$('theme-dark').addEventListener('click', () => { store.set('theme', 'dark'); applyTheme(); });
$('lang-hr').addEventListener('click', () => { setLang('hr'); applyLang(); if (S.boot) render(); });
$('lang-en').addEventListener('click', () => { setLang('en'); applyLang(); if (S.boot) render(); });
if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

/* ---------------------------------------------------------------- views */

function show(which) {
  $('view-loading').hidden = which !== 'loading';
  $('view-login').hidden = which !== 'login';
  $('shell').hidden = which !== 'app';
  $('bnav').hidden = which !== 'app';
  document.body.classList.toggle('with-nav', which === 'app');
}

function showLogin(msg) {
  S.boot = null;
  show('login');
  $('login-error').hidden = !msg;
  $('login-error').textContent = msg || '';
  setTimeout(() => $('f-pass').focus(), 50);
}

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('btn-login');
  const pass = $('f-pass').value;
  if (!pass) { $('f-pass').focus(); return; }
  btn.disabled = true;
  $('login-error').hidden = true;
  try {
    await api('/api/login', { method: 'POST', body: { password: pass } });
    $('f-pass').value = '';
    await boot();
  } catch (err) {
    $('login-error').textContent = err.code === 'badlogin' ? t('loginBad') : err.code === 'nopassword' ? t('loginNoPass') : err.message;
    $('login-error').hidden = false;
  } finally { btn.disabled = false; }
});

export async function logout() {
  try { await api('/api/logout', { method: 'POST', body: {} }); } catch {}
  try { if (window.caches) await Promise.all(['spora-api', 'spora-photos-v1'].map((k) => caches.delete(k))); } catch {}
  showLogin();
}
window.addEventListener('spora:logout', logout);

onAuthLost(() => { if (S.boot) toast(t('errSession')); showLogin(); });

async function boot() {
  show('loading');
  try {
    await api('/api/me');
    await loadBoot();
  } catch (e) {
    if (e.code === 'auth' || e.status === 401) return showLogin();
    show('loading');
    const box = $('view-loading');
    box.replaceChildren();
    const p = document.createElement('p');
    p.className = 'err';
    p.textContent = e.message;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn-ghost';
    b.textContent = t('retry');
    b.addEventListener('click', () => location.reload());
    box.append(p, b);
    return;
  }
  show('app');
  render({ scroll: 'top' });
}

/* ---------------------------------------------------------------- in-app links */

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-link]');
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin) return;
  e.preventDefault();
  go(url.pathname + url.search);
});

/* ---------------------------------------------------------------- service worker (read-only offline) */

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}

applyTheme();
applyLang();
boot();
