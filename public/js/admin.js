/* Painel de vendas — Coelhot Persianas */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const brl = n => (n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  const STATUS = ['novo', 'em contato', 'visita agendada', 'vendido', 'perdido'];
  const WA = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14c-.2.6-1.3 1.2-1.8 1.3-.5.1-1 .1-1.7-.1-.4-.1-.9-.3-1.6-.6-2.8-1.2-4.6-4-4.8-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.3-.3.6-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.1.1.3 0 .5l-.3.5-.4.5c-.1.1-.3.3-.1.6.2.3.7 1.2 1.6 2 1.1 1 2 1.3 2.3 1.4.3.1.4.1.6-.1l.9-1c.2-.3.4-.2.6-.1l2 .9c.3.1.4.2.5.3.1.1.1.7-.1 1.4z"/></svg>';

  let token = sessionStorage.getItem('adm') || '';
  let LEADS = [], STATS = {}, filter = 'todos';

  async function api(path, opts = {}) {
    const r = await fetch('/api/admin/' + path, { ...opts, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, ...(opts.headers || {}) } });
    if (r.status === 401) { logout(); throw new Error('401'); }
    if (!r.ok) throw new Error('Erro ' + r.status);
    return r.json();
  }
  function logout() { token = ''; sessionStorage.removeItem('adm'); $('#app').hidden = true; $('#login').hidden = false; }

  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault(); token = $('#pwd').value; $('#loginErr').textContent = '';
    try { await load(); sessionStorage.setItem('adm', token); $('#login').hidden = true; $('#app').hidden = false; }
    catch { $('#loginErr').textContent = 'Senha incorreta (ou ADMIN_PASSWORD não configurada no .env).'; }
  });
  $('#logout').addEventListener('click', logout);

  // abas
  $('#tabs').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    $$('#tabs button').forEach(x => x.classList.toggle('on', x === b));
    $$('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== b.dataset.tab; });
    if (b.dataset.tab === 'produtos') loadProds();
    if (b.dataset.tab === 'depoimentos') loadDeps();
  });

  // ---------- Orçamentos ----------
  async function load() {
    [LEADS, STATS] = await Promise.all([api('leads'), api('stats')]);
    renderKpis(); renderFilter(); renderLeads();
  }
  function sumStats(days) {
    const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
    const t = {};
    for (const [d, v] of Object.entries(STATS)) if (d >= since) for (const [k, n] of Object.entries(v)) t[k] = (t[k] || 0) + n;
    return t;
  }
  function renderKpis() {
    const s = sumStats(30);
    const since = Date.now() - 30 * 864e5;
    const l30 = LEADS.filter(l => new Date(l.criadoEm) >= since);
    const vendidos = LEADS.filter(l => l.status === 'vendido');
    const novos = LEADS.filter(l => l.status === 'novo').length;
    const conv = s.visita ? ((l30.length / s.visita) * 100).toFixed(1) + '%' : '—';
    const fech = LEADS.length ? Math.round((vendidos.length / LEADS.length) * 100) + '%' : '—';
    $('#kpis').innerHTML = [
      ['Visitas', s.visita || 0, 'últimos 30 dias'],
      ['Cliques no WhatsApp', s.whatsapp || 0, 'últimos 30 dias'],
      ['Orçamentos', l30.length, `conversão ${conv}`],
      ['Aguardando contato', novos, 'status “novo”', novos ? 'gold' : ''],
      ['Vendas fechadas', vendidos.length, `taxa ${fech} dos pedidos`],
      ['Faturado', brl(vendidos.reduce((a, l) => a + (l.valorVenda || 0), 0)), 'soma dos valores de venda', 'gold'],
    ].map(([t, v, e, c]) => `<div class="kpi ${c || ''}"><small>${t}</small><b>${v}</b><em>${e}</em></div>`).join('');
  }
  function renderFilter() {
    const count = s => LEADS.filter(l => l.status === s).length;
    $('#sf').innerHTML = ['todos', ...STATUS].map(s => `<button class="chip${s === filter ? ' on' : ''}" data-s="${s}">${s[0].toUpperCase() + s.slice(1)} ${s === 'todos' ? LEADS.length : count(s)}</button>`).join('');
  }
  $('#sf').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (b) { filter = b.dataset.s; renderFilter(); renderLeads(); } });
  $('#q').addEventListener('input', renderLeads);
  $('#reload').addEventListener('click', load);
  setInterval(() => { if (token && !$('#app').hidden && document.visibilityState === 'visible') load().catch(() => {}); }, 60000);

  function phoneLink(tel, nome) {
    let d = tel.replace(/\D/g, ''); if (d.length <= 11) d = '55' + d;
    return `https://wa.me/${d}?text=${encodeURIComponent(`Olá ${nome.split(' ')[0]}! Aqui é da Coelhot Persianas. Recebemos seu pedido de orçamento 😊`)}`;
  }
  function renderLeads() {
    const q = $('#q').value.trim().toLowerCase();
    const list = LEADS.filter(l => (filter === 'todos' || l.status === filter) &&
      (!q || [l.nome, l.telefone, l.cidade, l.bairro, l.mensagem].join(' ').toLowerCase().includes(q)));
    if (!list.length) { $('#leads').innerHTML = `<div class="empty">${LEADS.length ? 'Nenhum pedido neste filtro.' : 'Nenhum orçamento ainda. Divulgue o link do site no Instagram e WhatsApp! 🚀'}</div>`; return; }
    $('#leads').innerHTML = list.map(l => {
      const dt = new Date(l.criadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
      const origem = l.origem && (l.origem.utm_source || (l.origem.referrer ? new URL(l.origem.referrer, location.href).hostname : ''));
      return `<article class="lead" data-id="${l.id}" data-s="${esc(l.status)}">
        <div>
          <h3>${esc(l.nome)}</h3>
          <div class="meta">#${l.id.slice(-6).toUpperCase()} · ${dt}${l.cidade ? ' · ' + esc(l.cidade) : ''}${l.bairro ? ' - ' + esc(l.bairro) : ''}</div>
          <a class="tel" href="${phoneLink(l.telefone, l.nome)}" target="_blank" rel="noopener">${WA}${esc(l.telefone)}</a>
          <div style="margin-top:.6rem">${l.prazo ? `<span class="tag">⏱ ${esc(l.prazo)}</span>` : ''}${l.instalacao ? '<span class="tag">com instalação</span>' : ''}${origem ? `<span class="tag">origem: ${esc(origem)}</span>` : ''}</div>
        </div>
        <div>
          <ul>${l.itens.map(i => `<li><b>${esc(i.produtoNome)}</b>${i.ambiente ? ' · ' + esc(i.ambiente) : ''}${i.largura && i.altura ? ` · ${i.largura} x ${i.altura} m` : ''} · ${i.quantidade} un.${i.estimativa ? ` · ~${brl(i.estimativa)}` : ''}</li>`).join('')}</ul>
          ${l.total ? `<div class="meta" style="margin-top:.4rem">Estimativa total: <b style="color:var(--gold)">${brl(l.total)}</b></div>` : ''}
          ${l.mensagem ? `<div class="obs">“${esc(l.mensagem)}”</div>` : ''}
        </div>
        <div class="side">
          <select data-f="status">${STATUS.map(s => `<option${s === l.status ? ' selected' : ''}>${s}</option>`).join('')}</select>
          <input data-f="valorVenda" type="number" min="0" step="1" placeholder="Valor da venda (R$)" value="${l.valorVenda || ''}">
          <textarea data-f="notas" placeholder="Anotações (visita, cor escolhida...)">${esc(l.notas)}</textarea>
          <button class="del" data-del>Excluir</button>
        </div>
      </article>`;
    }).join('');
  }
  $('#leads').addEventListener('change', async e => {
    const f = e.target.dataset.f; if (!f) return;
    const card = e.target.closest('.lead'); const id = card.dataset.id;
    const upd = await api('leads/' + id, { method: 'PATCH', body: JSON.stringify({ [f]: e.target.value }) });
    const i = LEADS.findIndex(l => l.id === id); LEADS[i] = upd;
    card.dataset.s = upd.status; renderKpis(); renderFilter();
  });
  $('#leads').addEventListener('click', async e => {
    if (!e.target.matches('[data-del]')) return;
    const id = e.target.closest('.lead').dataset.id;
    if (!confirm('Excluir este pedido? Não dá para desfazer.')) return;
    await api('leads/' + id, { method: 'DELETE' }); LEADS = LEADS.filter(l => l.id !== id); renderKpis(); renderFilter(); renderLeads();
  });
  $('#csv').addEventListener('click', () => {
    const rows = [['id', 'data', 'status', 'nome', 'telefone', 'cidade', 'bairro', 'prazo', 'itens', 'estimativa', 'valor_venda', 'origem', 'mensagem', 'notas']];
    LEADS.forEach(l => rows.push([l.id, l.criadoEm, l.status, l.nome, l.telefone, l.cidade, l.bairro, l.prazo,
      l.itens.map(i => `${i.produtoNome} ${i.ambiente || ''} ${i.largura || '?'}x${i.altura || '?'} (${i.quantidade})`).join(' | '),
      l.total || '', l.valorVenda || '', (l.origem && l.origem.utm_source) || '', l.mensagem, l.notas]));
    const csv = '﻿' + rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `orcamentos-coelhot-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  });

  // ---------- Produtos ----------
  let PRODS = [];
  async function loadProds() { PRODS = await api('produtos'); renderProds(); }
  function renderProds() {
    $('#prods').innerHTML = PRODS.map((p, i) => `<div class="prod" data-i="${i}">
      <img src="${esc(p.imagem)}" alt="">
      <label>Nome<input data-k="nome" value="${esc(p.nome)}"></label>
      <label>Imagem<input data-k="imagem" value="${esc(p.imagem)}"></label>
      <label>Preço por m² (R$)<input data-k="precoM2" type="number" min="0" value="${p.precoM2 || 0}"></label>
      <button class="rm" data-rm title="Remover">✕</button>
      <label class="wide">Resumo<input data-k="resumo" value="${esc(p.resumo)}"></label>
      <label>Ambientes (vírgula)<input data-k="ambientes" value="${esc((p.ambientes || []).join(', '))}"></label>
      <label class="wide">Descrição<textarea data-k="descricao" rows="2">${esc(p.descricao)}</textarea></label>
      <label>Benefícios (vírgula)<input data-k="beneficios" value="${esc((p.beneficios || []).join(', '))}"></label>
    </div>`).join('');
  }
  function collectProds() {
    return $$('#prods .prod').map(el => {
      const o = { ...PRODS[+el.dataset.i] };
      $$('[data-k]', el).forEach(i => { o[i.dataset.k] = ['ambientes', 'beneficios'].includes(i.dataset.k) ? i.value.split(',').map(s => s.trim()).filter(Boolean) : i.value; });
      if (!o.id) o.id = (o.nome || 'produto').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      return o;
    });
  }
  $('#prods').addEventListener('click', e => { if (e.target.matches('[data-rm]') && confirm('Remover este produto?')) { PRODS = collectProds(); PRODS.splice(+e.target.closest('.prod').dataset.i, 1); renderProds(); } });
  $('#addProd').addEventListener('click', () => { PRODS = collectProds(); PRODS.push({ nome: 'Novo modelo', imagem: '/img/rolo.jpg', resumo: '', descricao: '', ambientes: [], beneficios: [], precoM2: 0 }); renderProds(); });
  $('#saveProds').addEventListener('click', async () => { PRODS = collectProds(); await api('produtos', { method: 'PUT', body: JSON.stringify(PRODS) }); flash('#prodSaved'); loadProds(); });

  // ---------- Depoimentos ----------
  let DEPS = [];
  async function loadDeps() { DEPS = await fetch('/api/depoimentos').then(r => r.json()); renderDeps(); }
  function renderDeps() {
    $('#deps').innerHTML = DEPS.length ? DEPS.map((d, i) => `<div class="dep" data-i="${i}">
      <label>Nome<input data-k="nome" value="${esc(d.nome)}"></label>
      <label>Cidade<input data-k="cidade" value="${esc(d.cidade)}"></label>
      <label>Estrelas<select data-k="nota">${[5, 4, 3, 2, 1].map(n => `<option${n === (d.nota || 5) ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <button class="rm" data-rm>✕</button>
      <label class="wide">Depoimento<textarea data-k="texto" rows="2">${esc(d.texto)}</textarea></label>
    </div>`).join('') : '<div class="empty">Nenhum depoimento cadastrado.</div>';
  }
  const collectDeps = () => $$('#deps .dep').map(el => Object.fromEntries($$('[data-k]', el).map(i => [i.dataset.k, i.value])));
  $('#deps').addEventListener('click', e => { if (e.target.matches('[data-rm]')) { DEPS = collectDeps(); DEPS.splice(+e.target.closest('.dep').dataset.i, 1); renderDeps(); } });
  $('#addDep').addEventListener('click', () => { DEPS = collectDeps(); DEPS.push({ nome: '', cidade: '', texto: '', nota: 5 }); renderDeps(); });
  $('#saveDeps').addEventListener('click', async () => { DEPS = collectDeps().filter(d => d.nome && d.texto); await api('depoimentos', { method: 'PUT', body: JSON.stringify(DEPS) }); flash('#depSaved'); renderDeps(); });

  function flash(sel) { $(sel).textContent = 'Salvo ✓'; setTimeout(() => { $(sel).textContent = ''; }, 2500); }

  if (token) load().then(() => { $('#login').hidden = true; $('#app').hidden = false; }).catch(() => {});
})();
