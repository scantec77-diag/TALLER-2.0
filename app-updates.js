import './library-actions.js';
const BUILD_VERSION = document.documentElement.dataset.appVersion || 'source';
// Las builds antiguas no tenían versión visible: se reconocen como la 12.
const DISPLAY_VERSION = document.documentElement.dataset.appDisplayVersion || '12';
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
let checking = false;

function showUpdate(version, displayVersion) {
  const label = displayVersion || version;
  if (versionBadge) versionBadge.textContent = 'Versión actual: ' + DISPLAY_VERSION;
  if (message) message.textContent = 'Versión ' + label + ' disponible. Tocá «Actualizar ahora» cuando quieras instalarla.';
  if (notice) notice.hidden = false;
  if (updateStatus?.status) updateStatus.status.textContent = 'Actualización disponible: versión ' + label;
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
  } catch (error) {
    if (updateStatus?.status) updateStatus.status.textContent = 'No se pudo aplicar la actualización: ' + (error?.message || 'error de conexión') + '. Tocá Comprobar actualización para reintentar.';
    applying = false;
    if (applyButton) { applyButton.disabled = false; applyButton.textContent = 'Actualizar ahora'; }
  }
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
    if (channel.channel !== 'stable' || !channel.version) {
      if (updateStatus?.status) updateStatus.status.textContent = 'El canal estable no devolvió una versión válida. Tocá Comprobar actualización para reintentar.';
      return;
    }
    if (channel.version === BUILD_VERSION) {
      if (updateStatus?.status) updateStatus.status.textContent = 'Versión ' + DISPLAY_VERSION + ' · Aplicación actualizada ✓';
      return;
    }
    showUpdate(channel.version, channel.displayVersion);
    if ('serviceWorker' in navigator && window.isSecureContext) {
      try {
        registration ||= await navigator.serviceWorker.register('./firebase-messaging-sw.js');
        await registration.update();
      } catch (_) {
        if (updateStatus?.status) updateStatus.status.textContent = 'Hay una actualización disponible. No pude comprobar el service worker; tocá Actualizar ahora.';
      }
    }
  } catch (error) {
    if (updateStatus?.status) updateStatus.status.textContent = error?.name === 'AbortError' ? 'El canal estable no respondió en 8 segundos. Revisá la conexión y tocá Comprobar actualización para reintentar.' : 'No pude consultar el canal estable. Revisá la conexión y tocá Comprobar actualización para reintentar.';
    console.info('No se pudo consultar el canal de actualizaciones de Taller.', error);
  } finally {
    checking = false;
    if (updateStatus?.button) updateStatus.button.disabled = false;
  }
}

applyButton?.addEventListener('click', installOrApplyUpdate);
updateStatus?.button.addEventListener('click', () => checkForUpdate(true));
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
