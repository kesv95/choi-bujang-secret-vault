import { createClient } from '@supabase/supabase-js';

// 2단계: 가상 메모를 학습용 Supabase 테이블에서 읽는 서버 함수입니다.
// 서버 전용 키는 환경변수에서만 읽고, 응답·로그에는 넣지 않습니다.
// 주의: 3단계 로그인 전까지 이 주소는 누구나 부를 수 있습니다(README 참고).
export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    response.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    return;
  }
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    response.status(500).json({ error: 'SERVER_NOT_CONFIGURED' });
    return;
  }
  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase
    .from('vault_notes')
    .select('id,title,content')
    .order('id', { ascending: true });
  if (error) {
    console.error('vault_notes read failed', error.code ?? 'unknown');
    response.status(502).json({ error: 'NOTES_READ_FAILED' });
    return;
  }
  response.status(200).json({ notes: data });
}
