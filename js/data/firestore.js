// Firestore over its REST API: no SDK, no listeners. The app keeps its own local copy and pulls only what changed.
const enc = v =>
  v === null || v === undefined ? { nullValue: null }
  : typeof v === 'boolean' ? { booleanValue: v }
  : typeof v === 'number' ? (Number.isSafeInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : typeof v === 'string' ? { stringValue: v }
  : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } }
  : { mapValue: { fields: encFields(v) } };
const encFields = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, enc(v)]));
const dec = v => {
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(dec);
  if ('mapValue' in v) return decFields(v.mapValue.fields || {});
  return null;
};
const decFields = f => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, dec(v)]));
export const codec = { enc, dec };

export class StoreError extends Error { constructor(kind, status, msg) { super(msg); this.kind = kind; this.status = status; } }

// getToken() returns a current Firebase ID token. email is the signed-in address in lower case.
export function firestoreStore({ projectId, getToken, email, host = 'https://firestore.googleapis.com', page = 1000, batch = 300 }) {
  const root = `projects/${projectId}/databases/(default)/documents`;
  const dir = `${root}/households/main/records`;
  async function call(path, body) {
    const tok = await getToken();
    let r;
    try {
      r = await fetch(`${host}/v1/${path}`, { method: 'POST', body: JSON.stringify(body),
        headers: { ...(tok && { Authorization: 'Bearer ' + tok }), 'Content-Type': 'application/json' } });
    } catch (e) { throw new StoreError('offline', 0, String(e)); }
    const j = await r.json().catch(() => null);
    if (r.ok) return j;
    const e = Array.isArray(j) ? j[0]?.error : j?.error;
    const kind = { 401: 'signin', 403: 'refused', 429: 'quota' }[r.status] || (r.status >= 500 ? 'server' : 'bad');
    throw new StoreError(kind, r.status, e?.message || 'HTTP ' + r.status);
  }
  return {
    // changes: [{ id, set: { field: value, ... } }]. Only named fields are written, so two people
    // editing different fields of one record both keep their work.
    async push(changes) {
      for (let i = 0; i < changes.length; i += batch) {
        await call(`${root}:commit`, { writes: changes.slice(i, i + batch).map(({ id, set }) => ({
          update: { name: `${dir}/${id}`, fields: encFields({ ...set, by: email }) },
          updateMask: { fieldPaths: [...Object.keys(set), 'by'] },
          updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] })) });
      }
    },
    // Everything changed since the cursor, oldest first. Reads two minutes again, because server times of
    // overlapping saves are not promised to become visible in order. Applying a record twice is harmless.
    async pull(cursor, onPage) {
      const from = cursor ? new Date(Date.parse(cursor) - 120000).toISOString() : '1970-01-01T00:00:00Z';
      let after = null, newest = cursor || null, count = 0;
      for (;;) {
        const rows = await call(`${root}/households/main:runQuery`, { structuredQuery: {
          from: [{ collectionId: 'records' }],
          where: { fieldFilter: { field: { fieldPath: 'at' }, op: 'GREATER_THAN', value: { timestampValue: from } } },
          orderBy: [{ field: { fieldPath: 'at' }, direction: 'ASCENDING' }, { field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
          ...(after && { startAt: { values: after, before: false } }), limit: page } });
        const docs = rows.filter(r => r.document).map(r => r.document);
        if (docs.length) {
          const last = docs[docs.length - 1];
          after = [last.fields.at, { referenceValue: last.name }];
          newest = last.fields.at.timestampValue;
          count += docs.length;
          await onPage(docs.map(d => ({ id: d.name.split('/').pop(), ...decFields(d.fields) })));
        }
        if (docs.length < page) return { cursor: newest, count };
      }
    }
  };
}
