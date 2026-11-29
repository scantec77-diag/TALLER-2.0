const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const launcher = fs.readFileSync('launcher.html', 'utf8');
const updater = fs.readFileSync('app-updates.js', 'utf8');
const workflow = fs.readFileSync('.github/workflows/publicar-taller.yml', 'utf8');

test('launcher preserves a pinned version and uses stable only for first install', () => {
  assert.match(launcher, /localStorage\.getItem\(key\)/);
  assert.match(launcher, /releases\/v'\+installed\+'\/index\.html/);
  assert.match(launcher, /updates\/stable\.json/);
  assert.ok(launcher.indexOf('let installed=localStorage.getItem(key)') < launcher.indexOf("fetch(new URL('updates/stable.json'"));
});

test('stable updates change version only after the user clicks the update button', () => {
  assert.match(updater, /applyButton\?\.addEventListener\('click', applySelectedUpdate\)/);
  assert.match(updater, /localStorage\.setItem\(PIN_KEY, availableDisplayVersion\)/);
  assert.doesNotMatch(updater, /SKIP_WAITING|location\.reload\(/);
  assert.match(updater, /available <= current/);
});

test('publishing keeps numbered releases and the root worker stable', () => {
  assert.match(workflow, /git archive "\$RELEASE_SHA"/);
  assert.match(workflow, /cp launcher\.html _site\/index\.html/);
  assert.doesNotMatch(workflow, /cp _site\/index\.html index\.html/);
  assert.doesNotMatch(workflow, /cp _site\/firebase-messaging-sw\.js firebase-messaging-sw\.js/);
});
