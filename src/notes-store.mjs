// 메모 테이블 접근은 모두 이 파일을 거칩니다. 서버 함수는 RLS를 우회하는 서버 전용 키를 쓰므로,
// 모든 질의에 owner_id 조건을 붙이는 일을 한 곳에서 강제합니다(새 경로가 생겨도 소유자 조건을 빠뜨리지 않게).
// 10단계: 같은 규칙으로 백업 사본(notes_backup)과 감사 기록(notes_audit)도 이 파일에서만 다룹니다.
import { createHash } from 'node:crypto';

const COLUMNS = 'id,title,body';
const BACKUP_COLUMNS = 'note_id,owner_id,title,body,content_sha256,taken_at';

// 사본 확인용 해시: 메모 ID·소유자·제목·내용을 고정 순서로 묶어 SHA-256 으로 만듭니다. 해시 자체에는 내용이 남지 않습니다.
export function contentHash({ id, owner_id: ownerId, title, body }) {
  return createHash('sha256').update(JSON.stringify([id, ownerId, title, body ?? ''])).digest('hex');
}

export function createNotesStore(db) {
  return Object.freeze({
    forOwner(ownerId) {
      if (typeof ownerId !== 'string' || !ownerId) throw new TypeError('owner_required');
      const table = () => db.from('notes');
      const backups = () => db.from('notes_backup');
      const audit = () => db.from('notes_audit');

      // 감사 기록은 덧붙이기만 합니다(수정·삭제 함수가 없습니다). 내용은 넣지 않고 해시만 남깁니다.
      const record = (event, noteId, detail = {}) => audit().insert({ event, note_id: noteId ?? null, owner_id: ownerId,
        detail: JSON.stringify(detail) });

      return Object.freeze({
        list: () => table().select(COLUMNS).eq('owner_id', ownerId).order('created_at', { ascending: true }),
        get: (id) => table().select(COLUMNS).eq('id', id).eq('owner_id', ownerId).maybeSingle(),
        create: ({ id, title, body }) => table().insert({ id, owner_id: ownerId, title, body }),
        update: (id, fields) => table()
          .update({ ...fields, updated_at: new Date().toISOString() })
          .eq('id', id).eq('owner_id', ownerId).select(COLUMNS).maybeSingle(),
        remove: (id) => table().delete().eq('id', id).eq('owner_id', ownerId).select('id'),

        record,
        // 검증한 사본 한 건을 저장합니다(메모 ID 하나에 사본 하나). 소유자는 항상 검증된 사용자입니다.
        saveBackup: ({ id, title, body }) => backups().upsert({
          note_id: id, owner_id: ownerId, title, body: body ?? '',
          content_sha256: contentHash({ id, owner_id: ownerId, title, body }), taken_at: new Date().toISOString(),
        }, { onConflict: 'note_id' }),
        getBackup: (id) => backups().select(BACKUP_COLUMNS).eq('note_id', id).eq('owner_id', ownerId).maybeSingle(),
        listBackups: () => backups().select('note_id').eq('owner_id', ownerId),
        // 12단계: 탈환 작전실이 이벤트 이름별 건수만 셉니다(읽기 전용, 상세 내용 열은 가져오지 않습니다).
        listAuditEvents: () => audit().select('event').eq('owner_id', ownerId).limit(1000),

        // 복원: 사본의 해시를 다시 계산해 맞을 때만, 그 메모 한 건만 되돌립니다. 다른 메모와 감사 기록은 건드리지 않습니다.
        async restore(id) {
          const { data: copy, error: readError } = await backups().select(BACKUP_COLUMNS)
            .eq('note_id', id).eq('owner_id', ownerId).maybeSingle();
          if (readError) return { error: readError };
          if (!copy) return { status: 'no_backup' };
          const expected = contentHash({ id: copy.note_id, owner_id: copy.owner_id, title: copy.title, body: copy.body });
          if (copy.note_id !== id || expected !== copy.content_sha256 || copy.owner_id !== ownerId) return { status: 'backup_corrupt' };

          const { data: current, error: currentError } = await table().select(COLUMNS)
            .eq('id', id).eq('owner_id', ownerId).maybeSingle();
          if (currentError) return { error: currentError };
          const before = current ? contentHash({ id, owner_id: ownerId, title: current.title, body: current.body }) : null;
          if (before === copy.content_sha256) {
            return { status: 'unchanged', id, owner_id: ownerId, content_sha256: copy.content_sha256, taken_at: copy.taken_at };
          }
          if (current) {
            const { error } = await table().update({ title: copy.title, body: copy.body, updated_at: new Date().toISOString() })
              .eq('id', id).eq('owner_id', ownerId);
            if (error) return { error };
          } else {
            const { error } = await table().insert({ id, owner_id: ownerId, title: copy.title, body: copy.body });
            if (error) return { error }; // 23505: 같은 ID 를 다른 사람이 쓰고 있으면 덮어쓰지 않습니다.
          }
          // 되돌린 뒤 메모를 다시 읽어 ID·소유자·내용 해시를 사본과 대조합니다. 하나라도 다르면 복원에 성공했다고 하지 않습니다.
          const { data: after, error: afterError } = await table().select(COLUMNS).eq('id', id).eq('owner_id', ownerId).maybeSingle();
          if (afterError) return { error: afterError };
          const afterHash = after ? contentHash({ id: after.id, owner_id: ownerId, title: after.title, body: after.body }) : null;
          if (!after || after.id !== copy.note_id || afterHash !== copy.content_sha256) {
            return { status: 'restore_mismatch', id, after_sha256: afterHash };
          }
          return { status: 'restored', id: after.id, owner_id: ownerId, content_sha256: afterHash, taken_at: copy.taken_at,
            before_sha256: before, verified: { id: true, owner_id: true, content_sha256: true } };
        },
      });
    },
  });
}
