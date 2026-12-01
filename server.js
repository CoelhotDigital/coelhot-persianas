/**
 * Coelhot Persianas — servidor do site/app
 * Node.js 18+ puro, sem dependências.  Rodar:  node server.js
 */
'use strict';
const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

// ---------- .env ----------
(function loadEnv() {
  const f = path.join(__dirname, '.env');
  if (!fs.existsSync(f)) return;
  for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
})();

const CFG = {
  port: +process.env.PORT || 3000,
  whatsapp: (process.env.WHATSAPP_NUMBER || '5511999999999').replace(/\D/g, ''),
  adminPassword: process.env.ADMIN_PASSWORD || '',
  showPrices: /^(1|true|sim|yes)$/i.test(process.env.SHOW_PRICES || ''),
  siteName: process.env.SITE_NAME || 'Coelhot Persianas',
  region: process.env.CITY_REGION || 'Atendemos toda a região',
  instagram: process.env.INSTAGRAM_URL || '',
  facebook: process.env.FACEBOOK_URL || '',
  youtube: process.env.YOUTUBE_URL || '',
  webhook: process.env.NOTIFY_WEBHOOK || '',
};
if (!CFG.adminPassword || CFG.adminPassword === 'troque-esta-senha') {
  console.warn('[aviso] Defina ADMIN_PASSWORD no .env — o painel /admin fica bloqueado até lá.');
}

const PUBLIC = path.join(__dirname, 'public');
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(DATA, { recursive: true });

// ---------- armazenamento JSON com escrita atômica e fila ----------
const queues = {};
function dataFile(name) { return path.join(DATA, name); }
async function readJSON(name, fallback) {
  try { return JSON.parse(await fsp.readFile(dataFile(name), 'utf8')); }
  catch { return fallback; }
}
function writeJSON(name, value) {
  const run = async () => {
    const tmp = dataFile(name + '.' + process.pid + '.tmp');
    await fsp.writeFile(tmp, JSON.stringify(value, null, 2));
    await fsp.rename(tmp, dataFile(name));
  };
  queues[name] = (queues[name] || Promise.resolve()).then(run, run);
  return queues[name];
}
async function update(name, fallback, fn) {
  const go = async () => {
    const v = await readJSON(name, fallback);
    const r = await fn(v);
    const tmp = dataFile(name + '.' + process.pid + '.tmp');
    await fsp.writeFile(tmp, JSON.stringify(v, null, 2));
    await fsp.rename(tmp, dataFile(name));
    return r;
  };
  const p = (queues[name] || Promise.resolve()).then(go, go);
  queues[name] = p.catch(() => {});
  return p;
}

// ---------- utilidades HTTP ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml',
};
const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'self'",
};
function send(res, status, body, headers = {}) {
  res.writeHead(status, { ...SEC_HEADERS, ...headers });
  res.end(body);
}
function json(res, status, obj) {
  send(res, status, JSON.stringify(obj), { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
}
function readBody(req, limit = 20000) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('too_large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(new Error('bad_json')); } });
    req.on('error', reject);
  });
}
function clientIp(req) {
  const direct = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  // só confia no X-Forwarded-For quando a conexão vem do Nginx/Docker local
  const fromProxy = /^(127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|::1$)/.test(direct);
  const fwd = fromProxy ? (req.headers['x-forwarded-for'] || '').split(',')[0].trim() : '';
  return fwd || direct;
}
function clean(v, max = 200) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max); }
function today() { return new Date().toISOString().slice(0, 10); }

// limite simples de requisições por IP
const hits = new Map();
function rateLimited(key, max, windowMs) {
  const now = Date.now();
  const arr = (hits.get(key) || []).filter(t => now - t < windowMs);
  arr.push(now); hits.set(key, arr);
  return arr.length > max;
}
setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (!v.some(t => now - t < 3600e3)) hits.delete(k); }, 600e3).unref();

function isAdmin(req) {
  if (!CFG.adminPassword || CFG.adminPassword === 'troque-esta-senha') return false;
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  const a = crypto.createHash('sha256').update(token).digest();
  const b = crypto.createHash('sha256').update(CFG.adminPassword).digest();
  return crypto.timingSafeEqual(a, b);
}

async function track(event) {
  const allowed = ['visita', 'whatsapp', 'orcamento_inicio', 'orcamento', 'produto', 'instalar'];
  if (!allowed.includes(event)) return;
  await update('stats.json', {}, s => {
    const d = today();
    s[d] = s[d] || {};
    s[d][event] = (s[d][event] || 0) + 1;
  });
}

function whatsappLink(text) {
  return `https://wa.me/${CFG.whatsapp}?text=${encodeURIComponent(text)}`;
}

// ---------- API ----------
async function api(req, res, url) {
  const p = url.pathname;
  const m = req.method;

  if (p === '/api/config' && m === 'GET') {
    return json(res, 200, {
      whatsapp: CFG.whatsapp, showPrices: CFG.showPrices, siteName: CFG.siteName, region: CFG.region,
      instagram: CFG.instagram, facebook: CFG.facebook, youtube: CFG.youtube,
    });
  }
  if (p === '/api/produtos' && m === 'GET') {
    const list = await readJSON('produtos.json', []);
    return json(res, 200, list.map(x => CFG.showPrices ? x : { ...x, precoM2: undefined }));
  }
  if (p === '/api/depoimentos' && m === 'GET') return json(res, 200, await readJSON('depoimentos.json', []));

  if (p === '/api/evento' && m === 'POST') {
    if (rateLimited('ev:' + clientIp(req), 60, 60e3)) return json(res, 429, { ok: false });
    try { const b = await readBody(req, 1000); await track(clean(b.tipo, 30)); } catch {}
    return json(res, 200, { ok: true });
  }

  if (p === '/api/orcamento' && m === 'POST') {
    const ip = clientIp(req);
    if (rateLimited('orc:' + ip, 6, 10 * 60e3)) return json(res, 429, { ok: false, erro: 'Muitas solicitações. Tente de novo em alguns minutos ou fale direto no WhatsApp.' });
    let b;
    try { b = await readBody(req); } catch { return json(res, 400, { ok: false, erro: 'Dados inválidos.' }); }
    if (b.website) return json(res, 200, { ok: true, id: 'x' }); // honeypot anti-spam

    const produtos = await readJSON('produtos.json', []);
    const itensIn = Array.isArray(b.itens) ? b.itens.slice(0, 20) : [];
    const itens = itensIn.map(i => {
      const prod = produtos.find(x => x.id === i.produto);
      const largura = Math.max(0, Math.min(20, parseFloat(String(i.largura).replace(',', '.')) || 0));
      const altura = Math.max(0, Math.min(20, parseFloat(String(i.altura).replace(',', '.')) || 0));
      const quantidade = Math.max(1, Math.min(50, parseInt(i.quantidade, 10) || 1));
      const area = Math.max(1, largura * altura) * quantidade; // mínimo cobrado 1 m² por peça
      return {
        produto: prod ? prod.id : '', produtoNome: prod ? prod.nome : 'Ainda não sei / quero ajuda',
        ambiente: clean(i.ambiente, 60), largura, altura, quantidade,
        estimativa: CFG.showPrices && prod && largura && altura ? Math.round(area * prod.precoM2) : null,
      };
    });
    const nome = clean(b.nome, 80);
    const telefone = clean(b.telefone, 30).replace(/[^\d+()\-\s]/g, '');
    if (nome.length < 2 || telefone.replace(/\D/g, '').length < 10 || !itens.length) {
      return json(res, 400, { ok: false, erro: 'Preencha nome, WhatsApp com DDD e ao menos um item.' });
    }
    const lead = {
      id: Date.now().toString(36) + crypto.randomBytes(3).toString('hex'),
      criadoEm: new Date().toISOString(),
      status: 'novo',
      nome, telefone,
      cidade: clean(b.cidade, 80),
      bairro: clean(b.bairro, 80),
      prazo: clean(b.prazo, 40),
      mensagem: clean(b.mensagem, 1000),
      instalacao: !!b.instalacao,
      itens,
      total: itens.every(i => i.estimativa != null) ? itens.reduce((s, i) => s + i.estimativa, 0) : null,
      origem: {
        utm_source: clean(b.utm && b.utm.utm_source, 60), utm_medium: clean(b.utm && b.utm.utm_medium, 60),
        utm_campaign: clean(b.utm && b.utm.utm_campaign, 80), referrer: clean(b.referrer, 200), pagina: clean(b.pagina, 200),
      },
      notas: '',
    };
    await update('leads.json', [], list => { list.unshift(lead); });
    track('orcamento').catch(() => {});

    const linhas = [
      `Olá! Acabei de pedir um orçamento no site da ${CFG.siteName}.`,
      `*Pedido:* #${lead.id.slice(-6).toUpperCase()}`,
      `*Nome:* ${lead.nome}`,
      lead.cidade ? `*Cidade:* ${lead.cidade}${lead.bairro ? ' - ' + lead.bairro : ''}` : '',
      '', ...itens.map((i, n) => `${n + 1}) ${i.produtoNome}${i.ambiente ? ' — ' + i.ambiente : ''}${i.largura && i.altura ? ` — ${i.largura}m x ${i.altura}m` : ''} — ${i.quantidade} un.`),
      lead.instalacao ? '\nCom instalação.' : '',
      lead.mensagem ? `\n*Obs.:* ${lead.mensagem}` : '',
    ].filter(Boolean).join('\n');

    if (CFG.webhook) {
      fetch(CFG.webhook, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipo: 'novo_orcamento', content: `Novo orçamento: ${lead.nome} (${lead.telefone})`, lead }) })
        .catch(e => console.error('webhook falhou:', e.message));
    }
    return json(res, 200, { ok: true, id: lead.id, total: lead.total, whatsappUrl: whatsappLink(linhas) });
  }

  // ----- admin -----
  if (p.startsWith('/api/admin/')) {
    if (rateLimited('adm:' + clientIp(req), 120, 60e3)) return json(res, 429, { ok: false });
    if (!isAdmin(req)) { await new Promise(r => setTimeout(r, 600)); return json(res, 401, { ok: false, erro: 'Senha incorreta' }); }

    if (p === '/api/admin/leads' && m === 'GET') return json(res, 200, await readJSON('leads.json', []));
    const lm = p.match(/^\/api\/admin\/leads\/([a-z0-9]+)$/);
    if (lm && m === 'PATCH') {
      let b; try { b = await readBody(req); } catch { return json(res, 400, { ok: false }); }
      const STATUS = ['novo', 'em contato', 'visita agendada', 'vendido', 'perdido'];
      const found = await update('leads.json', [], list => {
        const l = list.find(x => x.id === lm[1]); if (!l) return null;
        if (STATUS.includes(b.status)) { l.status = b.status; l.atualizadoEm = new Date().toISOString(); }
        if (typeof b.notas === 'string') l.notas = clean(b.notas, 2000);
        if (b.valorVenda !== undefined) l.valorVenda = Math.max(0, parseFloat(b.valorVenda) || 0);
        return l;
      });
      return found ? json(res, 200, found) : json(res, 404, { ok: false });
    }
    if (lm && m === 'DELETE') {
      await update('leads.json', [], list => { const i = list.findIndex(x => x.id === lm[1]); if (i >= 0) list.splice(i, 1); });
      return json(res, 200, { ok: true });
    }
    if (p === '/api/admin/stats' && m === 'GET') return json(res, 200, await readJSON('stats.json', {}));
    if (p === '/api/admin/produtos' && m === 'GET') return json(res, 200, await readJSON('produtos.json', []));
    if (p === '/api/admin/produtos' && m === 'PUT') {
      let b; try { b = await readBody(req, 200000); } catch { return json(res, 400, { ok: false }); }
      if (!Array.isArray(b)) return json(res, 400, { ok: false });
      const list = b.slice(0, 60).map(x => ({
        id: clean(x.id, 40).toLowerCase().replace(/[^a-z0-9-]/g, '-') || crypto.randomBytes(3).toString('hex'),
        nome: clean(x.nome, 80), imagem: clean(x.imagem, 200), resumo: clean(x.resumo, 200), descricao: clean(x.descricao, 1500),
        beneficios: (Array.isArray(x.beneficios) ? x.beneficios : []).slice(0, 6).map(v => clean(v, 60)),
        ambientes: (Array.isArray(x.ambientes) ? x.ambientes : []).slice(0, 8).map(v => clean(v, 40)),
        precoM2: Math.max(0, parseFloat(x.precoM2) || 0),
      }));
      await writeJSON('produtos.json', list);
      return json(res, 200, { ok: true });
    }
    if (p === '/api/admin/depoimentos' && m === 'PUT') {
      let b; try { b = await readBody(req, 100000); } catch { return json(res, 400, { ok: false }); }
      if (!Array.isArray(b)) return json(res, 400, { ok: false });
      await writeJSON('depoimentos.json', b.slice(0, 30).map(x => ({ nome: clean(x.nome, 60), cidade: clean(x.cidade, 60), texto: clean(x.texto, 500), nota: Math.min(5, Math.max(1, parseInt(x.nota, 10) || 5)) })));
      return json(res, 200, { ok: true });
    }
    return json(res, 404, { ok: false });
  }
  return json(res, 404, { ok: false, erro: 'Rota não encontrada' });
}

// ---------- arquivos estáticos ----------
async function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/admin' || rel === '/admin/') rel = '/admin.html';
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, 'Proibido');
  let st;
  try { st = await fsp.stat(file); } catch { st = null; }
  if (!st || !st.isFile()) {
    // páginas desconhecidas caem na home (SPA-friendly)
    if (!path.extname(rel)) return serveStatic(req, res, new URL('/', url));
    return send(res, 404, 'Não encontrado', { 'Content-Type': MIME['.txt'] });
  }
  const ext = path.extname(file).toLowerCase();
  const etag = `"${st.size.toString(16)}-${st.mtimeMs.toString(16)}"`;
  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream', ETag: etag,
    'Cache-Control': ['.html', '.webmanifest'].includes(ext) || rel === '/sw.js' ? 'no-cache' : 'public, max-age=604800',
  };
  if (req.headers['if-none-match'] === etag) return send(res, 304, '', headers);
  const compressible = /^(text|application\/(javascript|json|manifest)|image\/svg)/.test(headers['Content-Type']);
  if (compressible && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    headers['Content-Encoding'] = 'gzip'; headers.Vary = 'Accept-Encoding';
    res.writeHead(200, { ...SEC_HEADERS, ...headers });
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(file).pipe(zlib.createGzip()).pipe(res);
  }
  headers['Content-Length'] = st.size;
  res.writeHead(200, { ...SEC_HEADERS, ...headers });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/health') return json(res, 200, { ok: true });
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (!['GET', 'HEAD'].includes(req.method)) return send(res, 405, '');
    return await serveStatic(req, res, url);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, 500, { ok: false, erro: 'Erro interno' });
  }
});
server.listen(CFG.port, () => console.log(`${CFG.siteName} rodando em http://localhost:${CFG.port}`));
