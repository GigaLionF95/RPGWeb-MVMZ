// Site-wide settings: the extension warning the admin switches on the library page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { Library } from '../src/library.js';
import { importGame } from '../src/importer/index.js';
import { startServer } from '../src/server/index.js';
import { tmpdir, makeGame } from './helpers.js';

const auth = { Authorization: 'Bearer tok', 'Content-Type': 'application/json' };
/** The settings the play page hands its script. */
const playCfg = (html) => JSON.parse(/var G = (\{.*?\});/.exec(html)[1]);

async function setup(extra = {}) {
  const work = await tmpdir();
  const lib = new Library(path.join(work, 'd'));
  await importGame(lib, await makeGame(path.join(work, 'g'), 'mz'), { id: 'one', transcode: 'off' });
  const s = await startServer({ dataDir: lib.dataDir, port: 0, host: '127.0.0.1', adminToken: 'tok', publicLibrary: true, maxUploadBytes: 1 << 20, ...extra }, lib);
  return { s, base: `http://127.0.0.1:${s.address().port}` };
}

test('extension warning: on by default, only the admin switches it, the play page follows', async () => {
  const { s, base } = await setup();
  try {
    assert.deepEqual(await (await fetch(`${base}/api/site`)).json(), { tamperWarning: true });
    let r = await fetch(`${base}/play/one/`);
    const etagOn = r.headers.get('etag');
    assert.equal(playCfg(await r.text()).tamperWarning, true);

    r = await fetch(`${base}/api/site`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{"tamperWarning":false}' });
    assert.equal(r.status, 401, 'admin only');
    r = await fetch(`${base}/api/site`, { method: 'PATCH', headers: auth, body: JSON.stringify({ tamperWarning: false, adminToken: 'x', other: 1 }) });
    assert.deepEqual(await r.json(), { tamperWarning: false }, 'unknown keys are ignored');
    r = await fetch(`${base}/api/site`, { method: 'PATCH', headers: auth, body: JSON.stringify({ tamperWarning: 'yes' }) });
    assert.deepEqual(await r.json(), { tamperWarning: false }, 'wrong types are ignored');

    r = await fetch(`${base}/play/one/`, { headers: { 'If-None-Match': etagOn } });
    assert.equal(r.status, 200, 'a new page, not a 304');
    assert.equal(playCfg(await r.text()).tamperWarning, false);

    await fetch(`${base}/api/site`, { method: 'PATCH', headers: auth, body: '{"tamperWarning":true}' });
    assert.equal(playCfg(await (await fetch(`${base}/play/one/`)).text()).tamperWarning, true);
  } finally { s.close(); }
});

test('extension warning: the server config sets the starting value', async () => {
  const { s, base } = await setup({ tamperWarning: false });
  try {
    assert.deepEqual(await (await fetch(`${base}/api/site`)).json(), { tamperWarning: false });
    assert.equal(playCfg(await (await fetch(`${base}/play/one/`)).text()).tamperWarning, false);
  } finally { s.close(); }
});
