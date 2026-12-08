import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createNotesStore } from '../src/notes-store.mjs';

// 질의 흉내: 어떤 조건(eq)이 붙었는지 기록해서, 모든 동작에 owner_id 조건이 있는지 확인합니다.
function fakeDb(log) {
  return {
    from(table) {
      const call = { table, op: null, eq: {} };
      log.push(call);
      const builder = {
        select() { call.op ??= 'select'; return builder; },
        insert(row) { call.op = 'insert'; call.row = row; return builder; },
        update(row) { call.op = 'update'; call.row = row; return builder; },
        delete() { call.op = 'delete'; return builder; },
        eq(column, value) { call.eq[column] = value; return builder; },
        order() { return builder; },
        maybeSingle() { return builder; },
      };
      return builder;
    },
  };
}

test('every notes query is scoped to the verified owner', () => {
  const log = [];
  const notes = createNotesStore(fakeDb(log)).forOwner('owner-1');
  notes.list();
  notes.get('note-1');
  notes.update('note-1', { title: 't' });
  notes.remove('note-1');
  assert.equal(log.length, 4);
  for (const call of log) {
    assert.equal(call.table, 'notes');
    assert.equal(call.eq.owner_id, 'owner-1', call.op);
  }
});

test('create always stores the verified owner id, never a caller supplied one', () => {
  const log = [];
  const notes = createNotesStore(fakeDb(log)).forOwner('owner-1');
  notes.create({ id: 'note-2', title: 't', body: 'b', owner_id: 'someone-else' });
  assert.equal(log[0].row.owner_id, 'owner-1');
});

test('an owner is required', () => {
  const store = createNotesStore(fakeDb([]));
  assert.throws(() => store.forOwner(''));
  assert.throws(() => store.forOwner(undefined));
});
