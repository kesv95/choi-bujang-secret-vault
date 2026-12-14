// 11단계: 기기 등록부(devices) 접근은 모두 이 파일을 거칩니다. 메모 저장소(src/notes-store.mjs)와 같은 이유로,
// 서버 전용 키를 쓰는 서버 함수가 모든 질의에 owner_id 조건을 빠뜨리지 않도록 한곳에서 강제합니다.
// 이 테이블에는 기기 비밀 그 자체가 아니라 SHA-256 지문만 있습니다.
const COLUMNS = 'id,label,status,created_at,approved_at,last_seen_at';

export function createDevicesStore(db) {
  return Object.freeze({
    forOwner(ownerId) {
      if (typeof ownerId !== 'string' || !ownerId) throw new TypeError('owner_required');
      const table = () => db.from('devices');
      return Object.freeze({
        list: () => table().select(COLUMNS).eq('owner_id', ownerId).order('created_at', { ascending: true }),
        findBySecret: (secretHash) => table().select(COLUMNS)
          .eq('owner_id', ownerId).eq('secret_sha256', secretHash).maybeSingle(),
        create: ({ secretHash, label }) => table()
          .insert({ owner_id: ownerId, secret_sha256: secretHash, label, status: 'pending' })
          .select(COLUMNS).single(),
        // 승인 시각은 승인할 때만 채우고, 거부·회수 때는 비웁니다.
        setStatus: (id, status) => table()
          .update({ status, approved_at: status === 'approved' ? new Date().toISOString() : null })
          .eq('id', id).eq('owner_id', ownerId).select(COLUMNS).maybeSingle(),
        touch: (id) => table().update({ last_seen_at: new Date().toISOString() })
          .eq('id', id).eq('owner_id', ownerId),
      });
    },
  });
}
