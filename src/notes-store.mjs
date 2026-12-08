// 메모 테이블 접근은 모두 이 파일을 거칩니다. 서버 함수는 RLS를 우회하는 서버 전용 키를 쓰므로,
// 모든 질의에 owner_id 조건을 붙이는 일을 한 곳에서 강제합니다(새 경로가 생겨도 소유자 조건을 빠뜨리지 않게).
const COLUMNS = 'id,title,body';

export function createNotesStore(db) {
  return Object.freeze({
    forOwner(ownerId) {
      if (typeof ownerId !== 'string' || !ownerId) throw new TypeError('owner_required');
      const table = () => db.from('notes');
      return Object.freeze({
        list: () => table().select(COLUMNS).eq('owner_id', ownerId).order('created_at', { ascending: true }),
        get: (id) => table().select(COLUMNS).eq('id', id).eq('owner_id', ownerId).maybeSingle(),
        create: ({ id, title, body }) => table().insert({ id, owner_id: ownerId, title, body }),
        update: (id, fields) => table()
          .update({ ...fields, updated_at: new Date().toISOString() })
          .eq('id', id).eq('owner_id', ownerId).select(COLUMNS).maybeSingle(),
        remove: (id) => table().delete().eq('id', id).eq('owner_id', ownerId).select('id'),
      });
    },
  });
}
