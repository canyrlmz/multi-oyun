/* Çiz-Tahmin — tarayıcı modülü */
(() => {
  'use strict';

  const W = 1000;
  const H = 750;
  const FLUSH_MS = 50;

  let api = null;
  let r = null;
  let V = null;
  let g2d = null;
  let scale = 1;
  let strokes = [];
  let strokeKey = null;
  let tool = { c: '#1d2230', w: 6 };
  let cur = null; // çizilmekte olan yerel çizgi
  let pending = [];
  let flushTimer = 0;
  let nextS = Math.floor(Math.random() * 1e6);
  let lastSync = 0;
  let resizeObs = null;
  let phaseKey = '';

  const TEMPLATE = `
  <div class="ct-wrap">
    <div class="ct-top card">
      <div class="ct-word" data-ref="word"></div>
      <div class="ct-info muted small" data-ref="info"></div>
    </div>
    <div class="ct-main">
      <section class="ct-stage card">
        <div class="ct-canvas-wrap" data-ref="wrap">
          <canvas data-ref="canvas"></canvas>
          <div class="ct-overlay" data-ref="overlay" hidden></div>
        </div>
        <div class="ct-tools" data-ref="tools">
          <div class="ct-palette" data-ref="palette"></div>
          <div class="ct-sizes" data-ref="sizes"></div>
          <div class="ct-actions">
            <button class="btn small" type="button" data-ref="eraserBtn">Silgi</button>
            <button class="btn small" type="button" data-ref="undoBtn">↶ Geri al</button>
            <button class="btn small ghost" type="button" data-ref="clearBtn">Temizle</button>
          </div>
        </div>
      </section>
      <aside class="ct-side card">
        <ol class="ct-players" data-ref="players"></ol>
        <div class="ct-log" data-ref="log"></div>
        <form class="ct-guess" data-ref="guessForm" autocomplete="off">
          <input class="input" data-ref="guessInput" maxlength="40" placeholder="Tahminini yaz…">
          <button class="btn primary" type="submit">Tahmin</button>
        </form>
      </aside>
    </div>
  </div>`;

  const isPlayer = () => V.players.some((p) => p.id === api.me && p.active);
  const isDrawer = () => V.drawerId === api.me;
  const canDraw = () => V.phase === 'draw' && isDrawer();
  const iGuessed = () => !!V.players.find((p) => p.id === api.me)?.guessed;
  const upper = (s) => String(s || '').toLocaleUpperCase('tr');
  const colorOf = (id) => api.playerColor(Math.max(0, V.players.findIndex((p) => p.id === id)));

  /* ---------- tuval ---------- */
  function resize() {
    if (!r) return;
    const width = r.wrap.clientWidth;
    const dpr = window.devicePixelRatio || 1;
    r.canvas.width = Math.round(width * dpr);
    r.canvas.height = Math.round(width * 0.75 * dpr);
    r.canvas.style.height = `${width * 0.75}px`;
    scale = r.canvas.width / W;
    redraw();
  }

  function redraw() {
    if (!g2d) return;
    g2d.fillStyle = '#ffffff';
    g2d.fillRect(0, 0, r.canvas.width, r.canvas.height);
    for (const st of strokes) drawStroke(st, 0);
  }

  function drawStroke(st, from) {
    const p = st.p;
    if (!p.length) return;
    g2d.strokeStyle = st.c;
    g2d.fillStyle = st.c;
    g2d.lineWidth = st.w * scale;
    g2d.lineCap = 'round';
    g2d.lineJoin = 'round';
    if (p.length === 2) {
      g2d.beginPath();
      g2d.arc(p[0] * scale, p[1] * scale, (st.w * scale) / 2, 0, Math.PI * 2);
      g2d.fill();
      return;
    }
    const start = Math.max(0, from - 2);
    g2d.beginPath();
    g2d.moveTo(p[start] * scale, p[start + 1] * scale);
    for (let i = start + 2; i < p.length; i += 2) g2d.lineTo(p[i] * scale, p[i + 1] * scale);
    g2d.stroke();
  }

  function toLogical(e) {
    const rect = r.canvas.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * W);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * H);
    return [Math.max(0, Math.min(W, x)), Math.max(0, Math.min(H, y))];
  }

  function flush() {
    if (!cur || !pending.length) return;
    api.send({ a: 'draw', s: cur.s, c: cur.c, w: cur.w, p: pending });
    pending = [];
  }

  function onDown(e) {
    if (!V || !canDraw()) return;
    e.preventDefault();
    try { r.canvas.setPointerCapture(e.pointerId); } catch { /* bazı dokunmatik durumlarda desteklenmez */ }
    const [x, y] = toLogical(e);
    cur = { s: nextS++, c: tool.c, w: tool.w, p: [x, y] };
    strokes.push(cur);
    drawStroke(cur, 0);
    pending = [x, y];
    clearInterval(flushTimer);
    flushTimer = setInterval(flush, FLUSH_MS);
  }

  function onMove(e) {
    if (!cur) return;
    const [x, y] = toLogical(e);
    const p = cur.p;
    if (Math.abs(p[p.length - 2] - x) + Math.abs(p[p.length - 1] - y) < 3) return;
    p.push(x, y);
    drawStroke(cur, p.length - 2);
    pending.push(x, y);
    if (pending.length >= 500) flush();
  }

  function onUp() {
    if (!cur) return;
    flush();
    clearInterval(flushTimer);
    cur = null;
  }

  /* ---------- bölümler ---------- */
  function renderWord() {
    r.word.innerHTML = '';
    if (isDrawer() && V.word) {
      r.word.append(api.h('span', { class: 'ct-label', text: 'Çiz:' }), api.h('b', { class: 'ct-full', text: upper(V.word) }));
    } else if (V.word && (iGuessed() || ['reveal', 'over'].includes(V.phase))) {
      r.word.append(api.h('span', { class: 'ct-label', text: iGuessed() && V.phase === 'draw' ? 'Bildin! ✓' : 'Kelime:' }), api.h('b', { class: 'ct-full', text: upper(V.word) }));
    } else if (V.mask) {
      const tiles = api.h('span', { class: 'ct-mask' });
      for (const ch of V.mask) tiles.append(api.h('i', { class: ch === ' ' ? 'gap' : ch === '_' ? '' : 'shown', text: ch === '_' || ch === ' ' ? '' : upper(ch) }));
      r.word.append(tiles, api.h('span', { class: 'muted small', text: `${V.mask.replace(/ /g, '').length} harf` }));
    } else {
      r.word.append(api.h('span', { class: 'muted', text: 'Kelime seçiliyor…' }));
    }
    const drawer = V.players.find((p) => p.id === V.drawerId);
    r.info.textContent = `Tur ${V.round}/${V.rounds} · ✏️ ${drawer ? drawer.name : '—'}${isDrawer() ? ' (sen)' : ''}`;
  }

  function renderOverlay() {
    const o = r.overlay;
    o.innerHTML = '';
    let show = false;
    if (V.phase === 'choose') {
      show = true;
      if (isDrawer() && V.choices) {
        o.append(api.h('h3', { text: 'Çizeceğin kelimeyi seç' }));
        const row = api.h('div', { class: 'ct-choices' });
        for (const w of V.choices) row.append(api.h('button', { type: 'button', class: 'btn primary', text: upper(w), onclick: () => api.send({ a: 'choose', word: w }) }));
        o.append(row, api.h('p', { class: 'muted small', text: 'Seçmezsen biri rastgele seçilir.' }));
      } else {
        const d = V.players.find((p) => p.id === V.drawerId);
        o.append(api.h('h3', { text: `${d ? d.name : 'Çizen'} kelime seçiyor…` }), api.h('p', { class: 'muted', text: 'Tahmin kutusu hazır olsun!' }));
      }
    } else if (V.phase === 'reveal') {
      show = true;
      const who = V.players.filter((p) => p.guessed).map((p) => p.name);
      o.append(
        api.h('span', { class: 'eyebrow', text: 'Kelime' }),
        api.h('h2', { text: upper(V.word || '') }),
        api.h('p', { class: 'muted', text: who.length ? `Bilenler: ${who.join(', ')}` : 'Kimse bilemedi!' }),
      );
    }
    o.hidden = !show;
  }

  function renderTools() {
    const show = canDraw();
    r.tools.hidden = !show;
    if (!show) return;
    if (!r.palette.children.length) {
      for (const c of V.palette) {
        r.palette.append(api.h('button', { type: 'button', class: 'ct-color', style: `--c:${c}`, title: c, dataset: { c }, onclick: () => { tool.c = c; renderTools(); } }));
      }
      for (const w of V.sizes) {
        r.sizes.append(api.h('button', { type: 'button', class: 'ct-size', dataset: { w }, onclick: () => { tool.w = w; renderTools(); } }, api.h('i', { style: `width:${Math.max(4, w)}px;height:${Math.max(4, w)}px` })));
      }
    }
    for (const b of r.palette.children) b.classList.toggle('on', b.dataset.c === tool.c);
    for (const b of r.sizes.children) b.classList.toggle('on', Number(b.dataset.w) === tool.w);
    r.eraserBtn.classList.toggle('on', tool.c === '#ffffff');
  }

  function renderSide() {
    r.players.innerHTML = '';
    for (const p of [...V.players].sort((a, b) => b.score - a.score)) {
      r.players.append(api.h('li', { class: `${p.id === api.me ? 'me' : ''}${p.active ? '' : ' left'}${p.guessed ? ' ok' : ''}` },
        api.h('span', { class: 'dot', style: `background:${colorOf(p.id)}` }),
        api.h('span', { class: 'nm', text: p.name + (p.id === api.me ? ' (sen)' : '') }),
        p.drawer ? api.h('span', { class: 'ic', text: '✏️' }) : p.guessed ? api.h('span', { class: 'ic', text: '✓' }) : null,
        api.h('b', { text: p.score })));
    }
    const atBottom = r.log.scrollHeight - r.log.scrollTop - r.log.clientHeight < 40;
    r.log.innerHTML = '';
    for (const e of V.log) {
      if (e.kind === 'sys') r.log.append(api.h('p', { class: 'sys', text: e.text }));
      else if (e.kind === 'correct') r.log.append(api.h('p', { class: 'ok', text: `🎉 ${e.name} bildi!` }));
      else r.log.append(api.h('p', null, api.h('b', { style: `color:${colorOf(e.id)}`, text: `${e.name}: ` }), e.text));
    }
    if (atBottom) r.log.scrollTop = r.log.scrollHeight;
    const canGuess = isPlayer() && !isDrawer() && V.phase === 'draw' && !iGuessed();
    r.guessForm.hidden = !isPlayer() || isDrawer();
    r.guessInput.disabled = !canGuess;
    r.guessInput.placeholder = iGuessed() ? 'Bildin! Diğerlerini bekle…' : V.phase === 'draw' ? 'Tahminini yaz…' : 'Çizim başlayınca tahmin et';
  }

  function onFx(fx) {
    if (!V || !r) return;
    switch (fx.kind) {
      case 'draw': {
        if (fx.by === api.me) return;
        if (fx.key !== strokeKey) return;
        let st = strokes.length && strokes[strokes.length - 1].s === fx.s ? strokes[strokes.length - 1] : null;
        if (!st) {
          st = { s: fx.s, c: fx.c, w: fx.w, p: [] };
          strokes.push(st);
        }
        const from = st.p.length;
        st.p.push(...fx.p);
        drawStroke(st, from);
        return;
      }
      case 'undo':
        if (fx.key !== strokeKey) return;
        strokes = strokes.filter((s) => s.s !== fx.s);
        redraw();
        return;
      case 'clear':
        strokeKey = fx.key;
        strokes = [];
        cur = null;
        redraw();
        return;
      case 'strokes':
        strokeKey = fx.key;
        strokes = fx.strokes.map((s) => ({ ...s, p: [...s.p] }));
        redraw();
        return;
      case 'correct':
        if (fx.by === api.me) { api.sfx.win(); api.toast(`Bildin! +${fx.pts} puan`); }
        else api.sfx.plus();
        return;
      case 'close':
        api.sfx.tick();
        api.toast(`“${fx.text}” çok yakın!`);
        return;
      case 'hint':
        api.sfx.tick();
        return;
      case 'turnEnd':
        api.sfx.found();
        return;
      default:
    }
  }

  KK.register({
    id: 'ciz-tahmin',
    accent: '#5b6cff',
    accentSoft: '#e6e8ff',
    icon: `<svg viewBox="0 0 120 80" aria-hidden="true">
      <rect x="10" y="8" width="70" height="56" rx="8" fill="#fff" stroke="#c6cbff" stroke-width="2"/>
      <path d="M22 50c6-18 14-26 20-16s10 12 18-8" fill="none" stroke="#d4433a" stroke-width="4" stroke-linecap="round"/>
      <circle cx="62" cy="22" r="6" fill="#ffd43b"/>
      <path d="M86 58 104 22l8 4-18 36-9 4z" fill="#5b6cff"/>
      <path d="M104 22l2-4 8 4-2 4z" fill="#d4433a"/>
      <rect x="18" y="68" width="40" height="8" rx="4" fill="#e6e8ff"/>
    </svg>`,

    mount(root, a) {
      api = a;
      root.innerHTML = TEMPLATE;
      r = api.refs(root);
      g2d = r.canvas.getContext('2d');
      r.canvas.addEventListener('pointerdown', onDown);
      r.canvas.addEventListener('pointermove', onMove);
      r.canvas.addEventListener('pointerup', onUp);
      r.canvas.addEventListener('pointercancel', onUp);
      r.eraserBtn.addEventListener('click', () => { tool.c = '#ffffff'; tool.w = Math.max(tool.w, 24); renderTools(); });
      r.undoBtn.addEventListener('click', () => api.send({ a: 'undo' }));
      r.clearBtn.addEventListener('click', () => api.send({ a: 'clear' }));
      r.guessForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const text = r.guessInput.value.trim();
        if (!text) return;
        api.send({ a: 'guess', text });
        r.guessInput.value = '';
      });
      resizeObs = new ResizeObserver(resize);
      resizeObs.observe(r.wrap);
      resize();
      api.sync(); // oyun ortasında girildiyse mevcut çizimi al
    },

    render(view) {
      const prevPhase = V?.phase;
      V = view;
      if (V.strokeKey !== strokeKey) {
        strokeKey = V.strokeKey;
        strokes = [];
        cur = null;
        redraw();
      } else if (V.strokeCount > strokes.length && !cur && Date.now() - lastSync > 2000) {
        lastSync = Date.now();
        api.sync();
      }
      const key = `${V.phase}|${V.strokeKey}`;
      if (key !== phaseKey) {
        phaseKey = key;
        if (prevPhase && V.phase === 'draw') {
          api.sfx.go();
          if (!isDrawer()) setTimeout(() => r?.guessInput.focus(), 50);
        }
      }
      r.canvas.classList.toggle('can-draw', canDraw());
      renderWord();
      renderOverlay();
      renderTools();
      renderSide();
    },

    onFx,

    unmount() {
      clearInterval(flushTimer);
      resizeObs?.disconnect();
      V = null;
      r = null;
      g2d = null;
      strokes = [];
      strokeKey = null;
      cur = null;
      pending = [];
      phaseKey = '';
    },
  });
})();
