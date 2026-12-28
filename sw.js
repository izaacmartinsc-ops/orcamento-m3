// Guarda o app no aparelho para funcionar sem internet.
// Ao mudar qualquer arquivo do app (menos precos.json), aumente a VERSAO_APP aqui E a APP_VERSAO do index.html.
const VERSAO_APP = 12;
const VERSAO = 'm3-orcamento-v' + VERSAO_APP;
const ARQUIVOS = ['./', 'index.html', 'jspdf.umd.min.js', 'header.jpg', 'foto.jpg', 'precos.json', 'curvas.json',
  'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

// Instala a versão inteira ou nada: baixa tudo de novo do site (sem a cópia do navegador) e confere se o index.html é desta versão.
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSAO);
    await c.addAll(ARQUIVOS.map(a => new Request(a, {cache: 'reload'})));
    for (const a of ['./', 'index.html']) {
      const t = await (await c.match(a)).text();
      if (!t.includes('APP_VERSAO=' + VERSAO_APP + ';')) { await caches.delete(VERSAO); throw new Error('index.html ainda é de outra versão'); }
    }
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('m3-orcamento-') && k !== VERSAO).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const guardado = nome => caches.open(VERSAO).then(c => c.match(nome, {ignoreSearch: true}));

// Abrir o app: com internet vem sempre a versão do site; sem internet (ou depois de 5 s de espera), a cópia guardada.
async function abreApp(url) {
  const rede = fetch(url, {cache: 'no-cache'});
  rede.catch(() => {});
  try {
    const r = await Promise.race([rede, new Promise(ok => setTimeout(ok, 5000))]);
    if (r && r.ok && !r.redirected) return r;
  } catch (x) {}
  return (await guardado('index.html')) || rede;
}

// Telas da versão 11 para trás pedem "header.jpg" sem número de versão, e só na hora de gerar o PDF, depois de salvar a proposta.
// Em vez de entregar a imagem (sairia o modelo antigo), recarrega essa tela na versão nova com a proposta aberta.
async function telaAntiga(id) {
  try {
    const c = id && await self.clients.get(id);
    if (c && c.navigate) await c.navigate(new URL('./?abrir=ultima', self.registration.scope).href);
  } catch (x) {}
  // se o aparelho não deixar recarregar: um PNG incompleto faz o gerador de PDF parar com erro, e o PDF antigo não sai
  return new Response(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), {headers: {'Content-Type': 'image/png'}});
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // nuvem da equipe (Apps Script do Google): sempre direto na internet, nunca da cópia guardada
  if (/(^|\.)(script\.google\.com|googleusercontent\.com)$/.test(url.hostname)) return;
  const daqui = url.origin === self.location.origin;
  const arquivo = url.pathname.split('/').pop();
  if (req.mode === 'navigate') { e.respondWith(abreApp(url.href.split('#')[0])); return; }
  // o app lê o sw.js para saber qual é a versão publicada: nunca da cópia guardada
  if (daqui && arquivo === 'sw.js') return;
  if (daqui && arquivo === 'header.jpg' && !url.searchParams.has('v')) { e.respondWith(telaAntiga(e.clientId)); return; }
  // precos.json: tenta a internet primeiro (preço novo), senão usa a cópia guardada
  if (daqui && (arquivo === 'precos.json' || arquivo === 'curvas.json')) {
    e.respondWith(fetch(req).then(r => { const c = r.clone(); if (r.ok) caches.open(VERSAO).then(k => k.put(arquivo, c)); return r; })
      .catch(() => guardado(arquivo)));
    return;
  }
  if (daqui) {
    // arquivos do app: a cópia desta versão. Se a tela for de outra versão, busca no site, para nunca misturar as duas.
    const v = url.searchParams.get('v');
    if (v && v !== String(VERSAO_APP)) e.respondWith(fetch(req).catch(() => guardado(req)));
    else e.respondWith(guardado(req).then(hit => hit || fetch(req)));
    return;
  }
  // fontes do Google: usa a cópia guardada e atualiza em segundo plano
  e.respondWith(caches.match(req).then(hit => {
    const rede = fetch(req).then(r => {
      if (r.ok || r.type === 'opaque') { const c = r.clone(); caches.open(VERSAO).then(k => k.put(req, c)); }
      return r;
    });
    if (hit) rede.catch(() => {});
    return hit || rede;
  }));
});
