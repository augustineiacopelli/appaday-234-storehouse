import assert from 'node:assert/strict';
let n = 0;
export const t = async (name, f) => { try { await f(); n++; } catch (e) { console.error('FAIL', name); throw e; } };
export const done = label => console.log(`${label}: ${n} passed`);
export const eq = assert.deepEqual, ok = assert.ok;
