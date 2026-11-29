import './library-actions.js';

const BUILD_VERSION = document.documentElement.dataset.appVersion || 'source';
const DISPLAY_VERSION = document.documentElement.dataset.appDisplayVersion || '12';
const PIN_KEY = 'taller20_installed_release';
const APP_ROOT_URL = new URL('../../', import.meta.url);
const CHANNEL_URL = new URL('updates/stable.json', APP_ROOT_URL);
const isVersion = value => {
  const text = String(value ?? '');
  return text.length > 0 && [...text].every(character => character >= '0' && character <= '9');
};
const notice = document.getElementById('appUpdateNotice');
const message = document.getElementById('appUpdateMessage');
const applyButton = document.getElementById('applyAppUpdate');
let availableDisplayVersion = '';
let lastCheck = 0;
let checking = false;

if (!isVersion(localStorage.getItem(PIN_KEY))) {
  localStorage.setItem(PIN_KEY, DISPLAY_VERSION);
}

const versionBadge = (() => {
  const header = document.querySelector('header .header-brand');
  if (!header) return null;
  const badge = document.createElement('p');
  badge.id = 'appVersionBadge';
  badge.className = 'ui-version';
  badge.setAttribute('role', 'status');
  badge.setAttribute('aria-live', 'polite');
  badge.style.cssText = 'display:block;margin:4px 0 0;white-space:normal;overflow-wrap:anywhere';
  badge.textContent = 'Versión actual: ' + DISPLAY_VERSION;
  header.appendChild(badge);
  return badge;
})();

const updateStatus = (() => {
  const header = document.querySelector('header .header-brand');
  if (!header) return null;
  const controls = document.createElement('div');
  controls.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:4px 0';
  const status = document.createElement('span');
  status.id = 'appUpdateStatus';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.style.cssText = 'font-size:.78rem;color:#b7c6d7';
  status.textContent = 'Comprobando canal estable…';
  const button = document.createElement('button');
  button.id = 'checkAppUpdate';
  button.type = 'button';
  button.textContent = 'Comprobar actualización';
  button.style.cssText = 'background:#294563;color:#fff;border:1px solid #507091;border-radius:7px;padding:5px 8px;font:inherit;font-size:.78rem;cursor:pointer';
  controls.append(status, button);
  header.appendChild(controls);
  return {status, button};
})();

function showUpdate(displayVersion) {
  availableDisplayVersion = String(displayVersion);
  if (versionBadge) versionBadge.textContent = 'Versión actual: ' + DISPLAY_VERSION;
  if (message) message.textContent = 'Versión ' + availableDisplayVersion + ' disponible. Tocá «Actualizar ahora» cuando quieras instalarla.';
  if (notice) notice.hidden = false;
  if (updateStatus?.status) updateStatus.status.textContent = 'Actualización disponible: versión ' + availableDisplayVersion;
}

function applySelectedUpdate() {
  if (!isVersion(availableDisplayVersion)) return;
  localStorage.setItem(PIN_KEY, availableDisplayVersion);
  if (applyButton) {
    applyButton.disabled = true;
    applyButton.textContent = 'Abriendo versión ' + availableDisplayVersion + '…';
  }
  if (updateStatus?.status) updateStatus.status.textContent = 'Actualizando a la versión ' + availableDisplayVersion + '…';
  const launcher = new URL('./', APP_ROOT_URL);
  launcher.hash = location.hash;
  location.assign(launcher.href);
}

async function checkForUpdate(force = false) {
  const now = Date.now();
  if (!force && now - lastCheck < 60_000) return;
  if (checking) return;
  lastCheck = now;
  checking = true;
  if (updateStatus?.status) updateStatus.status.textContent = 'Comprobando canal estable…';
  if (updateStatus?.button) updateStatus.button.disabled = true;
  try {
    const url = new URL(CHANNEL_URL);
    url.searchParams.set('check', String(now));
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    let response;
    try { response = await fetch(url, {cache: 'no-store', signal: controller.signal}); }
    finally { clearTimeout(timeout); }
    if (!response.ok) {
      if (updateStatus?.status) updateStatus.status.textContent = 'No pude consultar el canal estable (HTTP ' + response.status + '). Tocá Comprobar actualización para reintentar.';
      return;
    }
    const channel = await response.json();
    const current = Number(DISPLAY_VERSION);
    const available = Number(channel.displayVersion);
    if (channel.channel !== 'stable' || !isVersion(channel.displayVersion) || !Number.isInteger(available) || available < 1) {
      if (updateStatus?.status) updateStatus.status.textContent = 'El canal estable no devolvió una versión válida. Tocá Comprobar actualización para reintentar.';
      return;
    }
    if (available <= current) {
      if (updateStatus?.status) updateStatus.status.textContent = 'Versión ' + DISPLAY_VERSION + ' · Aplicación actualizada ✓';
      return;
    }
    showUpdate(String(channel.displayVersion));
  } catch (error) {
    if (updateStatus?.status) updateStatus.status.textContent = error?.name === 'AbortError' ? 'El canal estable no respondió en 8 segundos. Revisá la conexión y tocá Comprobar actualización para reintentar.' : 'No pude consultar el canal estable. Revisá la conexión y tocá Comprobar actualización para reintentar.';
    console.info('No se pudo consultar el canal de actualizaciones de Taller.', error);
  } finally {
    checking = false;
    if (updateStatus?.button) updateStatus.button.disabled = false;
  }
}

applyButton?.addEventListener('click', applySelectedUpdate);
updateStatus?.button.addEventListener('click', () => checkForUpdate(true));
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register(new URL('firebase-messaging-sw.js', import.meta.url))
    .then(() => checkForUpdate(true))
    .catch(error => {
      console.info('La caché sin conexión no está disponible en este navegador.', error);
      checkForUpdate(true);
    });
} else {
  checkForUpdate(true);
}
window.addEventListener('focus', () => checkForUpdate());
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) checkForUpdate();
});
setInterval(() => checkForUpdate(), 5 * 60_000);
