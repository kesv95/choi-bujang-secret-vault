// 11단계: 설치형 웹앱의 서비스 워커. 화면 껍데기(HTML·아이콘·manifest)만 보관해서 오프라인에서도 앱이 열리게 합니다.
// /api/ 요청은 가로채지 않습니다. 로그인 정보, 기기 승인 정보, 메모 같은 보호 자료는 여기에 저장하지 않습니다.
const CACHE = 'byte-back-shell-v11';
const SHELL = ['/', '/manifest.webmanifest', '/icon.svg', '/icon-192.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return; // 보호 요청은 항상 서버로 갑니다.
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/')));
    return;
  }
  if (SHELL.includes(url.pathname)) {
    event.respondWith(fetch(request).catch(() => caches.match(request)));
  }
});
