/* Coelhot Persianas — app do site */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const brl = n => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  };

  let CFG = { whatsapp: '', showPrices: false };
  let PRODUTOS = [];

  // ---------- Rastreamento simples (sem cookies de terceiros) ----------
  const track = tipo => {
    try { navigator.sendBeacon ? navigator.sendBeacon('/api/evento', new Blob([JSON.stringify({ tipo })], { type: 'application/json' }))
      : fetch('/api/evento', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tipo }), keepalive: true }); } catch {}
  };
  try { if (!sessionStorage.getItem('v')) { sessionStorage.setItem('v', 1); track('visita'); } } catch {}
  document.addEventListener('click', e => { const t = e.target.closest('[data-track]'); if (t) track(t.dataset.track); });

  // UTM (origem do cliente: Google, Instagram, anúncio...)
  const utm = {};
  try {
    const q = new URLSearchParams(location.search);
    ['utm_source', 'utm_medium', 'utm_campaign'].forEach(k => { if (q.get(k)) sessionStorage.setItem(k, q.get(k)); utm[k] = sessionStorage.getItem(k) || ''; });
  } catch {}

  // ---------- Lottie ----------
  const anims = new Map();
  // usa o CDN; se falhar, tenta a cópia local /vendor/lottie_light.min.js; senão mostra ícones estáticos
  let lottieState = 'wait'; const waiting = [];
  function lottieReady(cb) { if (window.lottie) return cb(); if (lottieState === 'wait') waiting.push(cb); }
  function lottieDone(ok) { lottieState = ok ? 'ok' : 'fail'; if (!ok) document.documentElement.classList.add('no-lottie'); if (ok) waiting.splice(0).forEach(f => f()); }
  (function waitLottie(t = 0) {
    if (window.lottie) return lottieDone(true);
    if (t === 30) { const sc = document.createElement('script'); sc.src = '/vendor/lottie_light.min.js'; sc.onload = () => lottieDone(!!window.lottie); sc.onerror = () => lottieDone(false); document.head.appendChild(sc); return; }
    setTimeout(() => waitLottie(t + 1), 100);
  })();
  function mountLottie(el, src, opts = {}) {
    if (!window.lottie) return null;
    el.innerHTML = '';
    const a = lottie.loadAnimation({ container: el, renderer: 'svg', loop: opts.loop !== false, autoplay: false, path: src,
      rendererSettings: { preserveAspectRatio: 'xMidYMid meet' } });
    if (reduced) a.addEventListener('DOMLoaded', () => a.goToAndStop(opts.loop === false ? a.totalFrames - 1 : 0, true));
    anims.set(el, a);
    return a;
  }
  const lio = new IntersectionObserver(entries => entries.forEach(en => {
    const a = anims.get(en.target); if (!a || reduced) return;
    en.isIntersecting ? a.play() : a.pause();
  }), { threshold: .1 });
  lottieReady(() => $$('[data-lottie]').forEach(el => { mountLottie(el, el.dataset.lottie); lio.observe(el); }));

  // ---------- Reveal ao rolar ----------
  const rio = new IntersectionObserver(entries => entries.forEach(en => {
    if (en.isIntersecting) { en.target.classList.add('in'); rio.unobserve(en.target); }
  }), { threshold: .12 });
  const observeReveal = root => $$('.reveal:not(.in)', root).forEach((el, i) => { el.style.transitionDelay = (i % 6) * 70 + 'ms'; rio.observe(el); });
  observeReveal(document);

  // ---------- Header / menu ----------
  const header = $('.header');
  const onScroll = () => header.classList.toggle('scrolled', scrollY > 30);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  const nav = $('#nav'), menuBtn = $('#menuBtn');
  menuBtn.addEventListener('click', () => { const o = nav.classList.toggle('open'); menuBtn.setAttribute('aria-expanded', o); });
  nav.addEventListener('click', e => { if (e.target.tagName === 'A') { nav.classList.remove('open'); menuBtn.setAttribute('aria-expanded', false); } });
  const sio = new IntersectionObserver(entries => entries.forEach(en => {
    if (en.isIntersecting) $$('.nav a').forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + en.target.id));
  }), { rootMargin: '-45% 0px -50% 0px' });
  ['inicio', 'catalogo', 'sobre', 'depoimentos', 'orcamento', 'contato'].forEach(id => { const s = document.getElementById(id); if (s) sio.observe(s); });
  $('#year').textContent = new Date().getFullYear();

  // ---------- WhatsApp ----------
  const waUrl = text => `https://wa.me/${CFG.whatsapp}?text=${encodeURIComponent(text)}`;
  function applyConfig() {
    $$('[data-wa]').forEach(a => { a.href = waUrl('Olá! Vim pelo site da Coelhot Persianas e gostaria de um orçamento.'); });
    $$('[data-social]').forEach(a => { const u = CFG[a.dataset.social]; if (u) a.href = u; else a.remove(); });
    if (CFG.region) $('[data-region]').textContent = CFG.region;
  }
  setTimeout(() => { const f = $('.wa-float'); f.classList.add('talk'); setTimeout(() => f.classList.remove('talk'), 6000); }, 7000);

  // ---------- Catálogo ----------
  const grid = $('#grid'), filters = $('#filters');
  function renderCatalog() {
    grid.innerHTML = PRODUTOS.map(p => {
      const [a, ...b] = p.nome.split(' ');
      return `<button class="card reveal" data-id="${esc(p.id)}" data-amb="${esc((p.ambientes || []).join('|'))}" aria-label="Ver ${esc(p.nome)}">
        <img loading="lazy" src="${esc(p.imagem)}" alt="${esc(p.nome)}">
        <span class="label"><span>${esc(a)}<br>${esc(b.join(' '))}${CFG.showPrices && p.precoM2 ? `<small>a partir de ${brl(p.precoM2)}/m²</small>` : ''}</span>
        <span class="circle-arrow"><svg width="16" height="16"><use href="#i-arrow"/></svg></span></span></button>`;
    }).join('') + `<a href="#orcamento" class="card promo reveal" data-track="orcamento_inicio">
        <div class="lottie" data-promo-lottie><svg class="fb"><use href="#i-ruler"/></svg></div>
        <h3>Sob medida<br>para o seu espaço!</h3><p>Do projeto à instalação, com acabamento impecável.</p><div class="swoosh"></div></a>`;
    observeReveal(grid);
    lottieReady(() => { const el = $('[data-promo-lottie]'); mountLottie(el, '/lottie/medida.json'); lio.observe(el); });

    const ambs = [...new Set(PRODUTOS.flatMap(p => p.ambientes || []))].slice(0, 7);
    filters.innerHTML = ['Todos', ...ambs].map((a, i) => `<button class="chip${i ? '' : ' on'}" data-f="${esc(a)}">${esc(a)}</button>`).join('');
  }
  filters.addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    $$('.chip', filters).forEach(c => c.classList.toggle('on', c === b));
    const f = b.dataset.f;
    $$('.card[data-id]', grid).forEach(c => c.classList.toggle('hide', f !== 'Todos' && !c.dataset.amb.split('|').includes(f)));
  });

  // Modal do produto
  const modal = $('#modal'); let current = null, lastFocus = null;
  function openModal(p) {
    current = p; lastFocus = document.activeElement;
    $('#mImg').src = p.imagem; $('#mImg').alt = p.nome;
    $('#mTitle').textContent = p.nome; $('#mDesc').textContent = p.descricao || p.resumo || '';
    $('#mBen').innerHTML = (p.beneficios || []).map(b => `<li>${esc(b)}</li>`).join('');
    $('#mTags').innerHTML = (p.ambientes || []).map(b => `<span>${esc(b)}</span>`).join('');
    const pr = $('#mPrice'); pr.hidden = !(CFG.showPrices && p.precoM2); if (!pr.hidden) pr.textContent = `A partir de ${brl(p.precoM2)} por m²`;
    modal.classList.add('open'); modal.setAttribute('aria-hidden', 'false'); document.body.style.overflow = 'hidden';
    $('#modalX').focus(); track('produto');
  }
  function closeModal() { modal.classList.remove('open'); modal.setAttribute('aria-hidden', 'true'); document.body.style.overflow = ''; lastFocus && lastFocus.focus(); }
  grid.addEventListener('click', e => { const c = e.target.closest('.card[data-id]'); if (c) openModal(PRODUTOS.find(p => p.id === c.dataset.id)); });
  $('#modalX').addEventListener('click', closeModal);
  modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && modal.classList.contains('open')) closeModal(); });
  $('#mQuote').addEventListener('click', () => {
    closeModal();
    $$('#pick input').forEach(i => { i.checked = i.value === current.id; });
    goStep(1); $('#orcamento').scrollIntoView(); track('orcamento_inicio');
  });

  // ---------- Orçamento (wizard) ----------
  const form = $('#wizard');
  let step = 1;
  function goStep(n) {
    step = n;
    $$('.step', form).forEach(s => s.classList.toggle('on', +s.dataset.step === n));
    $$('.step-dot', form).forEach(d => d.classList.toggle('on', +d.dataset.dot <= n));
    if (n > 1 && n < 4) form.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  }
  function renderPick() {
    $('#pick').innerHTML = PRODUTOS.map(p => `<label><input type="checkbox" name="modelo" value="${esc(p.id)}"><img src="${esc(p.imagem)}" alt="" loading="lazy"><span>${esc(p.nome.replace('Persianas ', ''))}</span></label>`).join('')
      + `<label><input type="checkbox" name="modelo" value=""><div class="help">?</div><span>Não sei, quero ajuda</span></label>`;
  }
  const items = $('#items');
  function itemHTML(prodId, n) {
    const opts = PRODUTOS.map(p => `<option value="${esc(p.id)}"${p.id === prodId ? ' selected' : ''}>${esc(p.nome)}</option>`).join('');
    return `<div class="item"><div class="item-head"><span>Janela ${n}</span><button type="button" data-rm>Remover</button></div>
      <div class="fields">
        <label class="f full">Modelo<select data-k="produto"><option value=""${prodId ? '' : ' selected'}>Ainda não sei / quero ajuda</option>${opts}</select></label>
        <label class="f">Ambiente<input data-k="ambiente" list="ambs" placeholder="Ex.: Quarto"></label>
        <label class="f">Largura (m)<input data-k="largura" inputmode="decimal" placeholder="1,60"></label>
        <label class="f">Altura (m)<input data-k="altura" inputmode="decimal" placeholder="1,40"></label>
        <label class="f">Quantidade<input data-k="quantidade" type="number" min="1" max="50" value="1"></label>
      </div></div>`;
  }
  function renumber() { $$('.item', items).forEach((it, i) => { $('.item-head span', it).textContent = 'Janela ' + (i + 1); }); }
  function addItem(prodId) { items.insertAdjacentHTML('beforeend', itemHTML(prodId, items.children.length + 1)); updateEstimate(); }
  items.insertAdjacentHTML('afterend', `<datalist id="ambs">${['Sala', 'Quarto', 'Cozinha', 'Escritório', 'Varanda', 'Banheiro', 'Home office', 'Sala de reunião'].map(a => `<option value="${a}">`).join('')}</datalist>`);
  items.addEventListener('click', e => { if (e.target.matches('[data-rm]')) { e.target.closest('.item').remove(); renumber(); updateEstimate(); } });
  items.addEventListener('input', updateEstimate);
  $('#addItem').addEventListener('click', () => addItem(''));
  const num = v => parseFloat(String(v || '').replace(',', '.')) || 0;
  function readItems() {
    return $$('.item', items).map(it => Object.fromEntries($$('[data-k]', it).map(i => [i.dataset.k, i.value.trim()])));
  }
  function updateEstimate() {
    const box = $('#estimate');
    if (!CFG.showPrices) { box.hidden = true; return; }
    let total = 0, ok = true;
    for (const i of readItems()) {
      const p = PRODUTOS.find(x => x.id === i.produto);
      const l = num(i.largura), a = num(i.altura);
      if (!p || !p.precoM2 || !l || !a) { ok = false; continue; }
      total += Math.max(1, l * a) * Math.max(1, parseInt(i.quantidade, 10) || 1) * p.precoM2;
    }
    box.hidden = !total;
    $('#estimateVal').textContent = total ? (ok ? '' : 'a partir de ') + brl(Math.round(total)) : '—';
  }

  form.addEventListener('click', e => {
    if (e.target.closest('[data-prev]')) return goStep(step - 1);
    if (!e.target.closest('[data-next]')) return;
    const err = $(`[data-err="${step}"]`); err.textContent = '';
    if (step === 1) {
      const sel = $$('#pick input:checked').map(i => i.value);
      if (!sel.length) { err.textContent = 'Escolha pelo menos uma opção.'; return; }
      // cria um item por modelo escolhido que ainda não esteja na lista
      const existing = readItems().map(i => i.produto);
      sel.forEach(id => { if (!existing.includes(id)) addItem(id); });
      if (!items.children.length) addItem('');
      track('orcamento_inicio');
      goStep(2);
    } else if (step === 2) {
      if (!items.children.length) { err.textContent = 'Adicione ao menos uma janela.'; return; }
      goStep(3); setTimeout(() => form.nome.focus({ preventScroll: true }), 350);
    }
  });

  // máscara simples de telefone
  form.telefone.addEventListener('input', e => {
    let d = e.target.value.replace(/\D/g, '').slice(0, 11);
    if (d.length > 6) d = `(${d.slice(0, 2)}) ${d.slice(2, d.length - 4)}-${d.slice(-4)}`;
    else if (d.length > 2) d = `(${d.slice(0, 2)}) ${d.slice(2)}`;
    e.target.value = d;
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('[data-err="3"]'); err.textContent = '';
    if (form.nome.value.trim().length < 2) { err.textContent = 'Informe seu nome.'; form.nome.focus(); return; }
    if (form.telefone.value.replace(/\D/g, '').length < 10) { err.textContent = 'Informe seu WhatsApp com DDD.'; form.telefone.focus(); return; }
    const btn = $('#sendBtn'); btn.disabled = true; btn.lastChild.textContent = 'Enviando...';
    const body = {
      nome: form.nome.value, telefone: form.telefone.value, cidade: form.cidade.value, bairro: form.bairro.value,
      prazo: form.prazo.value, mensagem: form.mensagem.value, website: form.website.value,
      instalacao: $('#instalacao').checked, itens: readItems(), utm, referrer: document.referrer, pagina: location.pathname,
    };
    try {
      const r = await fetch('/api/orcamento', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.erro || 'Não foi possível enviar.');
      $('#doneWa').href = d.whatsappUrl;
      $('#doneText').textContent = `${body.nome.split(' ')[0]}, seu pedido foi registrado! Toque abaixo para enviar no WhatsApp e falar agora com um especialista.`;
      goStep(4);
      const el = $('#successLottie'); el.innerHTML = '<svg class="fb"><use href="#i-check"/></svg>';
      lottieReady(() => { const a = mountLottie(el, '/lottie/sucesso.json', { loop: false }); a && !reduced && a.play(); });
      maybeShowInstall(1500);
    } catch (ex) {
      err.textContent = ex.message + ' Se preferir, fale direto no WhatsApp.';
    } finally { btn.disabled = false; btn.lastChild.textContent = 'Receber orçamento'; }
  });
  $('#newQuote').addEventListener('click', () => { form.reset(); items.innerHTML = ''; updateEstimate(); goStep(1); });

  // ---------- Carrossel de trabalhos ----------
  const car = $('#carousel'), dots = $('#dots');
  const pages = () => Math.max(1, Math.round(car.scrollWidth / car.clientWidth));
  function buildDots() {
    const n = pages();
    dots.innerHTML = Array.from({ length: n }, (_, i) => `<button aria-label="Página ${i + 1}"${i ? '' : ' class="on"'}></button>`).join('');
  }
  dots.addEventListener('click', e => { const i = [...dots.children].indexOf(e.target); if (i >= 0) car.scrollTo({ left: i * car.clientWidth, behavior: 'smooth' }); });
  car.addEventListener('scroll', () => { const i = Math.round(car.scrollLeft / car.clientWidth); [...dots.children].forEach((d, k) => d.classList.toggle('on', k === i)); }, { passive: true });
  addEventListener('resize', buildDots); buildDots();
  if (!reduced) setInterval(() => {
    if (car.matches(':hover')) return;
    const max = car.scrollWidth - car.clientWidth;
    car.scrollTo({ left: car.scrollLeft >= max - 5 ? 0 : car.scrollLeft + car.querySelector('figure').clientWidth + 16, behavior: 'smooth' });
  }, 4000);

  // ---------- Depoimentos ----------
  function renderTestis(list) {
    if (!list.length) return;
    $('#depoimentos').hidden = false; $('[data-dep-link]').hidden = false;
    $('#testis').innerHTML = list.map(t => `<div class="testi reveal"><div class="stars">${'★'.repeat(t.nota || 5)}</div><p>“${esc(t.texto)}”</p><b>${esc(t.nome)}</b><small>${esc(t.cidade)}</small></div>`).join('');
    observeReveal($('#testis'));
  }

  // ---------- PWA (instalar como app) ----------
  let deferred = null;
  if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; maybeShowInstall(25000); });
  function maybeShowInstall(delay) {
    if (!deferred || store.get('installDismissed')) return;
    setTimeout(() => deferred && $('#install').classList.add('show'), delay);
  }
  $('#installBtn').addEventListener('click', async () => {
    if (!deferred) return; deferred.prompt(); const r = await deferred.userChoice;
    if (r.outcome === 'accepted') track('instalar');
    deferred = null; $('#install').classList.remove('show');
  });
  $('#installX').addEventListener('click', () => { store.set('installDismissed', '1'); $('#install').classList.remove('show'); });

  // ---------- Carregar dados ----------
  Promise.all([
    fetch('/api/config').then(r => r.json()),
    fetch('/api/produtos').then(r => r.json()),
    fetch('/api/depoimentos').then(r => r.json()).catch(() => []),
  ]).then(([cfg, prods, deps]) => {
    CFG = cfg; PRODUTOS = prods;
    applyConfig(); renderCatalog(); renderPick(); renderTestis(deps);
  }).catch(() => { grid.innerHTML = '<p style="grid-column:1/-1;text-align:center;color:#aaa">Não foi possível carregar o catálogo. Atualize a página.</p>'; });
})();
