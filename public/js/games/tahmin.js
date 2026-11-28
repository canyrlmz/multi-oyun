/* Tahmin Yarışması — tarayıcı modülü */
(() => {
  'use strict';

  let api = null;
  let r = null;
  let V = null;
  let qKey = '';

  const fmt = (n) => (n == null ? '—' : Number(n).toLocaleString('tr-TR', { maximumFractionDigits: 2 }));

  const TEMPLATE = `
  <div class="th-wrap">
    <section class="th-main card">
      <div class="th-head"><span class="eyebrow" data-ref="idx"></span><span class="th-cat" data-ref="cat"></span></div>
      <h2 class="th-q" data-ref="question"></h2>
      <form class="th-form" data-ref="form" autocomplete="off">
        <input class="input th-input" data-ref="input" inputmode="decimal" placeholder="Tahminin…">
        <span class="th-unit" data-ref="unit"></span>
        <button class="btn primary" type="submit" data-ref="sendBtn">Gönder</button>
      </form>
      <p class="th-mine" data-ref="mine"></p>
      <div class="th-reveal" data-ref="reveal">
        <div class="th-answer"><small>Doğru cevap</small><b data-ref="answer"></b><span class="muted small" data-ref="note"></span></div>
        <ol class="th-rows" data-ref="rows"></ol>
      </div>
    </section>
    <aside class="th-side card">
      <h4 class="sub">Puan durumu</h4>
      <ol class="th-scores" data-ref="scores"></ol>
    </aside>
  </div>`;

  const isPlayer = () => V.players.some((p) => p.id === api.me && p.active);
  const colorOf = (id) => api.playerColor(Math.max(0, V.players.findIndex((p) => p.id === id)));

  function render() {
    const asking = V.phase === 'question';
    const rv = V.reveal;
    r.idx.textContent = `Soru ${V.index}/${V.total}`;
    r.cat.textContent = asking ? V.question.cat : rv?.cat || '';
    r.question.textContent = asking ? V.question.q : rv?.q || '';
    r.form.hidden = !asking || !isPlayer() || V.myAnswer != null;
    r.unit.textContent = asking ? V.question.unit : '';
    r.mine.textContent = asking
      ? V.myAnswer != null ? `Tahminin: ${fmt(V.myAnswer)} ${V.question.unit} · diğerleri bekleniyor…` : isPlayer() ? '' : 'İzliyorsun.'
      : '';

    r.reveal.hidden = !rv || asking;
    if (rv && !asking) {
      r.answer.textContent = `${fmt(rv.a)} ${rv.unit}`.trim();
      r.note.textContent = rv.note;
      r.rows.innerHTML = '';
      for (const row of rv.rows) {
        r.rows.append(api.h('li', { class: `${row.pts ? 'won' : ''}${row.id === api.me ? ' me' : ''}` },
          api.h('span', { class: 'dot', style: `background:${colorOf(row.id)}` }),
          api.h('span', { class: 'nm', text: row.name }),
          api.h('span', { class: 'v', text: row.v == null ? 'cevap yok' : `${fmt(row.v)} ${rv.unit}`.trim() }),
          api.h('span', { class: 'd', text: row.dist == null ? '' : row.dist === 0 ? 'tam! 🎯' : `±${fmt(row.dist)}` }),
          api.h('b', { text: row.pts ? `+${row.pts}` : '' })));
      }
    }

    r.scores.innerHTML = '';
    for (const p of [...V.players].sort((a, b) => b.score - a.score)) {
      r.scores.append(api.h('li', { class: `${p.id === api.me ? 'me' : ''}${p.active ? '' : ' left'}` },
        api.h('span', { class: 'dot', style: `background:${colorOf(p.id)}` }),
        api.h('span', { class: 'nm', text: p.name + (p.id === api.me ? ' (sen)' : '') }),
        asking ? api.h('span', { class: `tag${p.answered ? ' ok' : ''}`, text: p.answered ? '✓' : '…' }) : null,
        api.h('b', { text: p.score })));
    }
  }

  KK.register({
    id: 'tahmin',
    accent: '#b8418a',
    accentSoft: '#f8e3ef',
    icon: `<svg viewBox="0 0 120 80" aria-hidden="true">
      <path d="M20 64 46 18l26 46z" fill="#cbd5c0"/><path d="M38 32l8-14 8 14-4 3-4-3-4 3z" fill="#fff"/>
      <path d="M58 64 78 30l20 34z" fill="#a7b89b"/>
      <rect x="66" y="6" width="44" height="20" rx="10" fill="#b8418a"/>
      <text x="88" y="20" text-anchor="middle" font-family="Segoe UI, sans-serif" font-weight="900" font-size="11" fill="#fff">5137?</text>
      <path d="M12 70h96" stroke="#1d2230" stroke-width="3" stroke-linecap="round"/>
    </svg>`,

    mount(root, a) {
      api = a;
      root.innerHTML = TEMPLATE;
      r = api.refs(root);
      r.form.addEventListener('submit', (e) => {
        e.preventDefault();
        const v = r.input.value.trim();
        if (!v) return api.bump(r.input, 'shake');
        api.send({ a: 'answer', v });
        api.sfx.click();
      });
    },

    render(view) {
      V = view;
      const key = `${V.index}|${V.phase}`;
      if (key !== qKey) {
        qKey = key;
        if (V.phase === 'question') {
          r.input.value = '';
          setTimeout(() => { if (V?.phase === 'question' && isPlayer()) r.input.focus(); }, 50);
        }
      }
      render();
    },

    onFx(fx) {
      if (!V) return;
      if (fx.kind === 'reveal') api.sfx.found();
      else if (fx.kind === 'answered' && fx.by !== api.me) api.sfx.tick();
    },

    unmount() {
      V = null;
      r = null;
      qKey = '';
    },
  });
})();
