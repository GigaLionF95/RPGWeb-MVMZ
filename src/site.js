// Site-wide settings the admin changes from the library page (<data>/site.json).
// The primary owns them; replicas copy them on every sync pass.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

/** Setting name -> type. Anything else in a request or a file is ignored. */
const KEYS = {
  // Tell players when a browser extension garbles canvas/WebGL (see runtime checkTampering).
  tamperWarning: 'boolean',
};

function clean(obj) {
  const out = {};
  for (const [k, type] of Object.entries(KEYS)) if (obj && typeof obj[k] === type) out[k] = obj[k];
  return out;
}

/**
 * @param {string} dataDir
 * @param {{ tamperWarning?: boolean }} defaults  from the server config
 */
export function createSite(dataDir, defaults = {}) {
  const file = path.join(dataDir, 'site.json');
  const base = { tamperWarning: true, ...clean(defaults) };
  let cache = null, at = 0;

  function saved() {
    try { return clean(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { return {}; }
  }
  /** Current settings. Other worker processes write the file: re-read it after a second. */
  function get() {
    const now = Date.now();
    if (!cache || now - at > 1000) { cache = { ...base, ...saved() }; at = now; }
    return cache;
  }
  async function store(obj) {
    const tmp = `${file}.${crypto.randomBytes(4).toString('hex')}`;
    await fsp.writeFile(tmp, JSON.stringify(obj, null, 2));
    await fsp.rename(tmp, file);
    cache = null;
    return get();
  }
  return {
    get,
    /** Change some settings; unknown keys and wrong types are ignored. */
    update: (patch) => store({ ...saved(), ...clean(patch) }),
    /** Replica: take the primary's settings as they are. */
    replace: (obj) => store(clean(obj)),
  };
}
