/* Hedef Sayı — tarayıcı modülü */
(() => {
  'use strict';

  const OPS = [
    { op: '+', label: '+' },
    { op: '-', label: '−' },
    { op: '*', label: '×' },
    { op: '/', label: '÷' },
  ];

  let api = null;
  let r = null;
  let V = null;
  let roundKey = '';
  let cards = []; // { id, value, expr, base }
  let history = [];
  let selected = null;
  let pendingOp = null;
  let nextId = 1;

  const TEMPLATE = `
  <div class="hs-wrap">
    <section class="hs-main card">
      <div class="hs-target">
        <span class="eyebrow" data-ref="roundText"></span>
        <div class="hs-target-num" data-ref="target">—</div>
        <span class="muted small">hedef</span>
      </div>
      <div class="hs-cards" data-ref="cards"></div>
      <div class="hs-ops" data-ref="ops"></div>
      <div class="hs-row">
        <button class="btn" type="button" data-ref="undoBtn">↶ Geri al</button>
        <button class="btn ghost" type="button" data-ref="resetBtn">Baştan</button>
      </div>
      <div class="hs-pick" data-ref="pick"></div>
      <button class="btn primary big" type="button" data-ref="sendBtn">Gönder</button>
      <p class="hs-best" data-ref="best"></p>
      <div class="hs-results" data-ref="results"></div>
    </section>
    <aside class="hs-side card">
      <h4 class="sub">Oyuncular</h4>
      <ol class="hs-players" data-ref="players"></ol>
      <p class="muted small hs-tip">Kartlara tıkla: bir sayı, bir işlem, bir sayı daha. Sonuç yeni kart olur.</p>
    </aside>
  </div>`;

  const pretty = (expr) => String(expr || '').replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−');
  const strip = (expr) => (expr.startsWith('(') && expr.endsWith(')') ? expr.slice(1, -1) : expr);
  const playing = () => V.phase === 'round' && V.players.some((p) => p.id === api.me && p.active);

  function initCards() {
    cards = V.numbers.map((n) => ({ id: nextId++, value: n, expr: String(n), base: true }));
    history = [];
    selected = null;
    pendingOp = null;
  }

  function combine(a, b, op) {
    let value;
    if (op === '+') value = a.value + b.value;
    else if (op === '-') value = a.value - b.value;
    else if (op === '*') value = a.value * b.value;
    else value = b.value !== 0 && a.value % b.value === 0 ? a.value / b.value : NaN;
    if (op === '-' && value <= 0) return { error: 'Çıkarmada sonuç pozitif olmalı. Büyük sayıyı önce seç.' };
    if (op === '/' && !Number.isInteger(value)) return { error: 'Bölme tam bölünmeli.' };
    return { value, expr: `(${a.expr}${op}${b.expr})` };
  }

  function onCard(id) {
    if (!playing()) return;
    if (selected === null) {
      selected = id;
    } else if (selected === id) {
      selected = null;
      pendingOp = null;
    } else if (!pendingOp) {
      selected = id;
    } else {
      const a = cards.find((c) => c.id === selected);
      const b = cards.find((c) => c.id === id);
      const res = combine(a, b, pendingOp);
      if (res.error) {
        api.toast(res.error);
        api.bump(r.cards, 'shake');
        return;
      }
      history.push(cards.map((c) => ({ ...c })));
      const card = { id: nextId++, value: res.value, expr: res.expr, base: false };
      const at = cards.indexOf(a);
      cards = cards.filter((c) => c !== a && c !== b);
      cards.splice(Math.min(at, cards.length), 0, card);
      selected = card.id;
      pendingOp = null;
      api.sfx.click();
    }
    renderBuilder();
  }

  function onOp(op) {
    if (!playing() || selected === null) return;
    pendingOp = pendingOp === op ? null : op;
    renderBuilder();
  }

  function renderBuilder() {
    if (!V || !r) return;
    const live = playing();
    r.cards.innerHTML = '';
    for (const c of cards) {
      const dist = V.target ? Math.abs(V.target - c.value) : null;
      r.cards.append(api.h('button', {
        type: 'button',
        class: `hs-card${c.base ? '' : ' made'}${c.id === selected ? ' sel' : ''}${dist === 0 ? ' exact' : ''}`,
        disabled: !live,
        title: c.base ? '' : pretty(strip(c.expr)),
        onclick: () => onCard(c.id),
      }, api.h('b', { text: c.value }), c.base ? null : api.h('small', { text: pretty(strip(c.expr)) })));
    }
    r.ops.innerHTML = '';
    for (const { op, label } of OPS) {
      r.ops.append(api.h('button', {
        type: 'button',
        class: `hs-op${pendingOp === op ? ' on' : ''}`,
        disabled: !live || selected === null,
        text: label,
        onclick: () => onOp(op),
      }));
    }
    r.undoBtn.disabled = !live || !history.length;
    r.resetBtn.disabled = !live || !history.length;
    const sel = cards.find((c) => c.id === selected);
    if (sel && V.target) {
      const d = Math.abs(V.target - sel.value);
      r.pick.textContent = `Seçili: ${sel.value}${sel.base ? '' : ` = ${pretty(strip(sel.expr))}`} · ${d === 0 ? 'TAM İSABET!' : `hedefe ${d} uzak`}`;
    } else {
      r.pick.textContent = live ? 'Bir kart seç, sonra bir işlem ve ikinci kart.' : '';
    }
    r.pick.classList.toggle('exact', !!sel && sel.value === V.target);
    r.sendBtn.disabled = !live || !sel;
    r.sendBtn.textContent = sel ? `Gönder: ${sel.value}` : 'Göndermek için bir kart seç';
    r.ops.hidden = !live;
    r.undoBtn.parentElement.hidden = !live;
    r.sendBtn.hidden = !live;
    r.cards.hidden = V.phase === 'countdown';
  }

  function renderInfo() {
    r.roundText.textContent = `Tur ${V.round}/${V.rounds}`;
    r.target.textContent = V.target ?? '?';
    const b = V.myBest;
    r.best.textContent = b ? `En iyin: ${b.value} = ${pretty(strip(b.expr))} · ${b.dist === 0 ? 'tam isabet 🎯' : `${b.dist} uzak`}` : V.phase === 'round' ? 'Henüz göndermedin.' : '';
    r.best.classList.toggle('exact', b?.dist === 0);

    r.players.innerHTML = '';
    for (const p of [...V.players].sort((a, b2) => b2.score - a.score)) {
      const idx = V.players.indexOf(p);
      r.players.append(api.h('li', { class: `${p.id === api.me ? 'me' : ''}${p.active ? '' : ' left'}` },
        api.h('span', { class: 'dot', style: `background:${api.playerColor(idx)}` }),
        api.h('span', { class: 'nm', text: p.name + (p.id === api.me ? ' (sen)' : '') }),
        V.phase === 'round' ? api.h('span', { class: `dist${p.dist === 0 ? ' exact' : ''}`, text: p.dist == null ? '—' : p.dist === 0 ? 'tam!' : `${p.dist} uzak` }) : null,
        api.h('b', { text: p.score })));
    }

    r.results.innerHTML = '';
    r.results.hidden = !V.rows;
    if (V.rows) {
      r.results.append(api.h('h4', { class: 'sub', text: `Tur ${V.round} sonuçları · hedef ${V.target}` }));
      for (const row of V.rows) {
        r.results.append(api.h('div', { class: `hs-res${row.dist === 0 ? ' exact' : ''}${row.id === api.me ? ' me' : ''}` },
          api.h('span', { class: 'nm', text: row.name }),
          api.h('span', { class: 'ex', text: row.expr ? `${pretty(strip(row.expr))} = ${row.value}` : 'göndermedi' }),
          api.h('span', { class: 'd', text: row.dist == null ? '' : row.dist === 0 ? '🎯' : `${row.dist} uzak` }),
          api.h('b', { text: `+${row.pts}${row.first ? ' (ilk!)' : ''}` })));
      }
    }
  }

  KK.register({
    id: 'hedef-sayi',
    accent: '#0e7490',
    accentSoft: '#dcf1f6',
    icon: `<svg viewBox="0 0 120 80" aria-hidden="true">
      <rect x="34" y="6" width="52" height="24" rx="8" fill="#0e7490"/>
      <text x="60" y="24" text-anchor="middle" font-family="Segoe UI, sans-serif" font-weight="900" font-size="16" fill="#fff">487</text>
      ${[7, 3, 25, 9, 4, 1].map((n, k) => `<rect x="${12 + k * 16}" y="44" width="14" height="18" rx="4" fill="#fff" stroke="#9fd3e0" stroke-width="1.5"/><text x="${19 + k * 16}" y="57" text-anchor="middle" font-family="Segoe UI, sans-serif" font-weight="800" font-size="${n > 9 ? 8 : 10}" fill="#1d2230">${n}</text>`).join('')}
      <text x="60" y="76" text-anchor="middle" font-family="Segoe UI, sans-serif" font-weight="800" font-size="10" fill="#0e7490">+ − × ÷</text>
    </svg>`,

    mount(root, a) {
      api = a;
      root.innerHTML = TEMPLATE;
      r = api.refs(root);
      r.undoBtn.addEventListener('click', () => {
        if (!history.length) return;
        cards = history.pop();
        selected = null;
        pendingOp = null;
        renderBuilder();
      });
      r.resetBtn.addEventListener('click', () => {
        if (!history.length) return;
        cards = history[0];
        history = [];
        selected = null;
        pendingOp = null;
        renderBuilder();
      });
      r.sendBtn.addEventListener('click', () => {
        const sel = cards.find((c) => c.id === selected);
        if (sel) api.send({ a: 'submit', expr: strip(sel.expr) });
      });
    },

    render(view) {
      const prevPhase = V?.phase;
      V = view;
      const key = `${V.round}|${V.phase === 'countdown' ? 'c' : 'r'}`;
      if (key !== roundKey) {
        roundKey = key;
        if (V.numbers.length) initCards();
        else cards = [];
        if (prevPhase && V.phase === 'round') api.sfx.go();
        if (prevPhase && V.phase === 'results') api.sfx.found();
      }
      renderInfo();
      renderBuilder();
    },

    onFx(fx) {
      if (!V || fx.kind !== 'submit') return;
      if (fx.by === api.me) (fx.dist === 0 ? api.sfx.win : api.sfx.plus)();
      else if (fx.dist === 0) {
        api.sfx.alarm();
        api.toast(`${fx.name} tam isabet buldu!`);
      }
    },

    unmount() {
      V = null;
      r = null;
      roundKey = '';
      cards = [];
      history = [];
      selected = null;
      pendingOp = null;
    },
  });
})();
