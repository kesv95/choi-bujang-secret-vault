import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contentHash, createNotesStore } from '../src/notes-store.mjs';

// 질의 흉내: 메모·사본·감사 기록 세 테이블을 메모리에 두고 필요한 동작만 흉내 냅니다.

const mkDb = () => {
  const tables = { notes: [], notes_backup: [], notes_audit: [] };
  const pk = { notes: 'id', notes_backup: 'note_id', notes_audit: null };
  return { tables, from(name) {
    const st = { op: 'select', filters: {}, row: null };
    const rows = () => tables[name];
    const match = (r) => Object.entries(st.filters).every(([k, v]) => r[k] === v);
    const run = () => {
      if (st.op === 'insert') {
        const key = pk[name];
        if (key && rows().some((r) => r[key] === st.row[key])) return { error: { code: '23505' } };
        rows().push({ ...st.row }); return { data: null, error: null };
      }
      if (st.op === 'upsert') {
        const key = pk[name]; const i = rows().findIndex((r) => r[key] === st.row[key]);
        if (i >= 0) rows()[i] = { ...rows()[i], ...st.row }; else rows().push({ ...st.row });
        return { data: null, error: null };
      }
      if (st.op === 'update') { const hit = rows().filter(match); hit.forEach((r) => Object.assign(r, st.row)); return { data: hit, error: null }; }
      if (st.op === 'delete') { const hit = rows().filter(match); tables[name] = rows().filter((r) => !match(r)); return { data: hit, error: null }; }
      return { data: rows().filter(match).map((r) => ({ ...r })), error: null };
    };
    const b = { select() { return b; }, insert(r) { st.op = 'insert'; st.row = r; return b; }, upsert(r) { st.op = 'upsert'; st.row = r; return b; },
      update(r) { st.op = 'update'; st.row = r; return b; }, delete() { st.op = 'delete'; return b; },
      eq(k, v) { st.filters[k] = v; return b; }, order() { return b; },
      maybeSingle() { const r = run(); return Promise.resolve({ data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data, error: r.error }); },
      then(res, rej) { return Promise.resolve(run()).then(res, rej); } };
    return b; } };
};

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const N1 = '11111111-1111-4111-8111-111111111111';
const N2 = '22222222-2222-4222-8222-222222222222';

async function setup() {
  const db = mkDb();
  const store = createNotesStore(db);
  const b = store.forOwner(B);
  await b.create({ id: N1, title: '원본 제목', body: '원본 내용' });
  await b.saveBackup({ id: N1, title: '원본 제목', body: '원본 내용' });
  await b.create({ id: N2, title: '다른 메모', body: '그대로' });
  await b.saveBackup({ id: N2, title: '다른 메모', body: '그대로' });
  await b.record('note_created', N1, {});
  return { db, store, a: store.forOwner(A), b };
}

test('변조된 메모 한 건만 사본으로 되돌리고 다른 메모는 그대로 둔다', async () => {
  const { b } = await setup();
  await b.update(N1, { title: '변조됨', body: 'EVIL' });
  const result = await b.restore(N1);
  assert.equal(result.status, 'restored');
  assert.deepEqual(result.verified, { id: true, owner_id: true, content_sha256: true });
  assert.equal(result.id, N1);
  assert.equal(result.owner_id, B);
  assert.equal(result.content_sha256, contentHash({ id: N1, owner_id: B, title: '원본 제목', body: '원본 내용' }));
  assert.equal((await b.get(N1)).data.body, '원본 내용');
  assert.equal((await b.get(N2)).data.body, '그대로');
});

test('삭제된 메모도 같은 ID로 되살리고, 이미 같으면 아무것도 바꾸지 않는다', async () => {
  const { b } = await setup();
  await b.remove(N1);
  assert.equal((await b.restore(N1)).status, 'restored');
  assert.equal((await b.get(N1)).data.title, '원본 제목');
  assert.equal((await b.restore(N1)).status, 'unchanged');
});

test('사본이 없거나 남의 사본이면 복원하지 않는다', async () => {
  const { a, b } = await setup();
  assert.equal((await b.restore('33333333-3333-4333-8333-333333333333')).status, 'no_backup');
  assert.equal((await a.restore(N1)).status, 'no_backup');
});

test('사본의 해시가 맞지 않으면 메모를 건드리지 않는다', async () => {
  const { db, b } = await setup();
  db.tables.notes_backup.find((row) => row.note_id === N2).body = '사본이 바뀜';
  await b.update(N2, { body: '바뀐 본문' });
  assert.equal((await b.restore(N2)).status, 'backup_corrupt');
  assert.equal((await b.get(N2)).data.body, '바뀐 본문');
});

test('다른 사람이 쓰는 ID는 덮어쓰지 않고, 감사 기록에는 내용이 없다', async () => {
  const { db, a, b } = await setup();
  const N3 = '44444444-4444-4444-8444-444444444444';
  await b.saveBackup({ id: N3, title: 't', body: 'b' });
  await a.create({ id: N3, title: 'A의 것', body: 'a' });
  assert.equal((await b.restore(N3)).error.code, '23505');
  assert.equal((await a.get(N3)).data.title, 'A의 것');
  assert.equal(JSON.stringify(db.tables.notes_audit).includes('원본 내용'), false);
});
