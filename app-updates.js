import './library-actions.js';
const BUILD_VERSION = document.documentElement.dataset.appVersion || 'source';
const CHANNEL_URL = new URL('./updates/stable.json', document.baseURI);
const notice = document.getElementById('appUpdateNotice');
const message = document.getElementById('appUpdateMessage');
const applyButton = document.getElementById('applyAppUpdate');
let registration = null;
let applying = false;
let lastCheck = 0;

const versionBadge = (() => {
  const header = document.querySelector('header .header-brand');
  if (!header) return null;
  const badge = document.createElement('p');
  badge.id = 'appVersionBadge';
  badge.className = 'ui-version';
  badge.setAttribute('role', 'status');
  badge.setAttribute('aria-live', 'polite');
  badge.style.cssText = 'display:block;margin:4px 0 0;white-space:normal;overflow-wrap:anywhere';
  badge.textContent = 'Versión actual: ' + BUILD_VERSION;
  header.appendChild(badge);
  return badge;
})();

function showUpdate(version) {
  if (versionBadge) versionBadge.textContent = 'Actualización disponible: ' + BUILD_VERSION + ' → ' + version;
  if (message) message.textContent = 'Actualización disponible: ' + BUILD_VERSION + ' → ' + version + ' en el canal estable.';
  if (notice) notice.hidden = false;
}

async function installOrApplyUpdate() {
  if (applying) return;
  applying = true;
  if (applyButton) {
    applyButton.disabled = true;
    applyButton.textContent = 'Actualizando…';
  }
  try {
    if (!registration && 'serviceWorker' in navigator) {
      registration = await navigator.serviceWorker.register('./firebase-messaging-sw.js');
    }
    if (registration?.waiting) {
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {once: true});
      setTimeout(() => location.reload(), 8000);
      registration.waiting.postMessage({type: 'SKIP_WAITING'});
      return;
    }
    await registration?.update().catch(() => {});
    if (registration?.waiting) {
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {once: true});
      setTimeout(() => location.reload(), 8000);
      registration.waiting.postMessage({type: 'SKIP_WAITING'});
      return;
    }
    location.reload();
  } catch (_) {
    location.reload();
  }
}

async function checkForUpdate(force = false) {
  const now = Date.now();
  if (!force && now - lastCheck < 60_000) return;
  lastCheck = now;
  try {
    const url = new URL(CHANNEL_URL);
    url.searchParams.set('check', String(now));
    const response = await fetch(url, {cache: 'no-store'});
    if (!response.ok) return;
    const channel = await response.json();
    if (channel.channel !== 'stable' || !channel.version || channel.version === BUILD_VERSION) return;
    showUpdate(channel.version);
    if ('serviceWorker' in navigator) {
      registration ||= await navigator.serviceWorker.register('./firebase-messaging-sw.js');
      await registration.update().catch(() => {});
      if (registration.waiting) showUpdate(channel.version);
    }
  } catch (error) {
    console.info('No se pudo consultar el canal de actualizaciones de Taller.', error);
  }
}

applyButton?.addEventListener('click', installOrApplyUpdate);
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('./firebase-messaging-sw.js')
    .then(value => { registration = value; return checkForUpdate(true); })
    .catch(error => {
      console.info('La actualización automática no está disponible en este navegador.', error);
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
