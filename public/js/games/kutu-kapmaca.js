/* Kutu Kapmaca — tarayıcı modülü */
(() => {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const M = 22; // kenar boşluğu
  const S = 60; // nokta aralığı

  let api = null;
  let r = null;
  let V = null;
  let builtN = 0;
  let lines = { h: [], v: [] };
  let hits = { h: [], v: [] };
  let boxEls = [];

  const TEMPLATE = `
  <div class="kk-wrap">
    <section class="kk-board card">
      <p class="kk-turn" data-ref="turn"></p>
      <svg class="kk-svg" data-ref="svg"></svg>
    </section>
    <aside class="kk-side card">
      <h4 class="sub">Oyuncular <small data-ref="left"></small></h4>
      <ol class="kk-players" data-ref="players"></ol>
      <p class="muted small kk-tip">İpucu: Bir kutuya üçüncü kenarı çizersen, dördüncüyü rakibin kapar.</p>
    </aside>
  </div>`;

  function svg(tag, attrs = {}) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  }

  const myMark = () => V.players.find((p) => p.id === api.me)?.mark || 0;
  const myTurn = () => V.phase === 'play' && V.turnId === api.me;
  const colorOfMark = (m) => api.playerColor(m - 1);

  function coords(t, i, n) {
    if (t === 'h') {
      const row = Math.floor(i / n);
      const c = i % n;
      return [M + c * S, M + row * S, M + (c + 1) * S, M + row * S];
    }
    const row = Math.floor(i / (n + 1));
    const c = i % (n + 1);
    return [M + c * S, M + row * S, M + c * S, M + (row + 1) * S];
  }

  function build(n) {
    builtN = n;
    const size = M * 2 + n * S;
    const root = r.svg;
    root.innerHTML = '';
    root.setAttribute('viewBox', `0 0 ${size} ${size}`);
    const gBoxes = svg('g');
    const gLines = svg('g');
    const gHits = svg('g');
    const gDots = svg('g');
    boxEls = [];
    for (let b = 0; b < n * n; b++) {
      const row = Math.floor(b / n);
      const c = b % n;
      const rect = svg('rect', { x: M + c * S + 5, y: M + row * S + 5, width: S - 10, height: S - 10, rx: 8, class: 'kk-box' });
      const label = svg('text', { x: M + c * S + S / 2, y: M + row * S + S / 2 + 7, 'text-anchor': 'middle', class: 'kk-box-label' });
      gBoxes.append(rect, label);
      boxEls.push([rect, label]);
    }
    lines = { h: [], v: [] };
    hits = { h: [], v: [] };
    for (const t of ['h', 'v']) {
      const count = t === 'h' ? (n + 1) * n : n * (n + 1);
      for (let i = 0; i < count; i++) {
        const [x1, y1, x2, y2] = coords(t, i, n);
        const line = svg('line', { x1, y1, x2, y2, class: 'kk-line' });
        const hit = svg('line', { x1, y1, x2, y2, class: 'kk-hit' });
        hit.addEventListener('click', () => pick(t, i));
        hit.addEventListener('pointerenter', () => line.classList.add('hover'));
        hit.addEventListener('pointerleave', () => line.classList.remove('hover'));
        gLines.append(line);
        gHits.append(hit);
        lines[t].push(line);
        hits[t].push(hit);
      }
    }
    for (let row = 0; row <= n; row++) {
      for (let c = 0; c <= n; c++) gDots.append(svg('circle', { cx: M + c * S, cy: M + row * S, r: 5.5, class: 'kk-dot' }));
    }
    root.append(gBoxes, gLines, gHits, gDots);
  }

  function renderBoard() {
    if (V.n !== builtN) build(V.n);
    r.svg.style.setProperty('--mine', colorOfMark(myMark() || 1));
    r.svg.classList.toggle('my-turn', myTurn());
    for (const t of ['h', 'v']) {
      const data = t === 'h' ? V.H : V.V;
      lines[t].forEach((line, i) => {
        const m = Number(data[i]);
        line.classList.toggle('on', m > 0);
        line.classList.toggle('last', !!V.last && V.last.t === t && V.last.i === i);
        line.style.stroke = m ? colorOfMark(m) : '';
        hits[t][i].classList.toggle('open', !m && myTurn());
      });
    }
    boxEls.forEach(([rect, label], b) => {
      const m = Number(V.boxes[b]);
      rect.style.fill = m ? colorOfMark(m) : '';
      rect.classList.toggle('on', m > 0);
      const owner = V.players.find((p) => p.mark === m);
      label.textContent = owner ? owner.name.slice(0, 1).toLocaleUpperCase('tr') : '';
    });
  }

  function renderSide() {
    r.left.textContent = `· ${V.left} kutu kaldı`;
    r.players.innerHTML = '';
    for (const p of [...V.players].sort((a, b) => b.score - a.score)) {
      r.players.append(api.h('li', { class: `${p.id === V.turnId ? 'turn' : ''}${p.id === api.me ? ' me' : ''}${p.active ? '' : ' left'}`, style: `--c:${colorOfMark(p.mark)}` },
        api.h('span', { class: 'sw' }),
        api.h('span', { class: 'nm', text: p.name + (p.id === api.me ? ' (sen)' : '') + (p.active ? '' : ' · ayrıldı') }),
        p.id === V.turnId ? api.h('span', { class: 'tag', text: 'sırada' }) : null,
        api.h('b', { text: p.score })));
    }
    const turnName = V.players.find((p) => p.id === V.turnId)?.name;
    r.turn.textContent = V.phase === 'countdown' ? 'Hazır ol…' : V.phase === 'play' ? (myTurn() ? 'Sıra sende! İki nokta arasına bir çizgi çek.' : `${turnName} düşünüyor…`) : 'Oyun bitti';
    r.turn.classList.toggle('mine', myTurn());
  }

  function pick(t, i) {
    if (!V || !myTurn()) return;
    if ((t === 'h' ? V.H : V.V)[i] !== '0') return;
    api.send({ a: 'line', d: t, i });
  }

  KK.register({
    id: 'kutu-kapmaca',
    accent: '#8a6d1c',
    accentSoft: '#f6eccf',
    icon: `<svg viewBox="0 0 120 80" aria-hidden="true">
      <rect x="34" y="14" width="18" height="18" rx="3" fill="#2c50cf" opacity=".35"/>
      <rect x="54" y="34" width="18" height="18" rx="3" fill="#d4433a" opacity=".35"/>
      <path d="M33 13h40M33 13v40M53 13v20M33 33h20M53 33h20M73 33v20M53 53h20" stroke="#1d2230" stroke-width="3" stroke-linecap="round"/>
      ${[0, 1, 2, 3].map((rr) => [0, 1, 2, 3].map((cc) => `<circle cx="${33 + cc * 20}" cy="${13 + rr * 20}" r="3.2" fill="#1d2230"/>`).join('')).join('')}
    </svg>`,

    mount(root, a) {
      api = a;
      root.innerHTML = TEMPLATE;
      r = api.refs(root);
      builtN = 0;
    },

    render(view) {
      const wasMine = V && myTurn();
      V = view;
      renderBoard();
      renderSide();
      if (!wasMine && myTurn() && V.last) api.sfx.go();
    },

    onFx(fx) {
      if (!V) return;
      if (fx.kind === 'line') {
        if (fx.gained) (fx.by === api.me ? api.sfx.found : api.sfx.plus)();
        else api.sfx.tick();
      } else if (fx.kind === 'auto') {
        api.toast(fx.by === api.me ? 'Süren doldu, senin yerine rastgele bir çizgi çekildi.' : `${fx.name} için süre doldu, rastgele çizgi çekildi.`);
      }
    },

    unmount() {
      V = null;
      r = null;
      builtN = 0;
    },
  });
})();
