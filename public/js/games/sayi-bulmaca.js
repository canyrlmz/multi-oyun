/* Sayı Bulmaca — tarayıcı modülü */
(() => {
  'use strict';

  let api = null;
  let r = null;
  let V = null;
  let phaseKey = '';
  let secretInput = '';
  let guessInput = '';
  let notes = new Array(10).fill(0); // 0 boş, 1 yok, 2 var

  const TEMPLATE = `
  <div class="sb-wrap">
    <section class="sb-secret card" data-ref="secretView">
      <span class="eyebrow">Hazırlık</span>
      <h3 data-ref="secretTitle">Gizli sayını belirle</h3>
      <p class="muted" data-ref="secretHelp"></p>
      <div class="sb-digits" data-ref="secretDigits"></div>
      <div class="sb-pad" data-ref="secretPad"></div>
      <div class="sb-row">
        <button class="btn" type="button" data-ref="randomBtn">Rastgele</button>
        <button class="btn primary" type="button" data-ref="readyBtn">Hazırım</button>
      </div>
      <button class="btn ghost" type="button" data-ref="editBtn">Düzenle</button>
      <ul class="sb-ready" data-ref="readyList"></ul>
    </section>

    <div class="sb-race" data-ref="raceView">
      <section class="sb-col card">
        <header class="sb-head">
          <div><span class="eyebrow" data-ref="mineEyebrow">Senin tahminlerin</span><h3 data-ref="mineTitle">Rakibin sayısını bul</h3></div>
          <span class="sb-count" data-ref="mineCount"></span>
        </header>
        <div class="sb-target"><span data-ref="mineTargetLabel">Rakibin sayısı</span><b data-ref="mineTarget"></b></div>
        <div class="sb-input" data-ref="guessArea">
          <div class="sb-digits" data-ref="guessDigits"></div>
          <div class="sb-pad" data-ref="guessPad"></div>
          <button class="btn primary big" type="button" data-ref="guessBtn">Tahmin et</button>
          <p class="muted small center-text">Klavyeyle de yazabilirsin: rakamlar, ⌫ ve Enter.</p>
        </div>
        <div class="sb-notes" data-ref="notesBox">
          <h4 class="sub">Not defteri <small>· tıkla: yok → var → boş</small></h4>
          <div class="sb-note-row" data-ref="notes"></div>
        </div>
        <ol class="sb-log" data-ref="mineLog"></ol>
      </section>

      <section class="sb-col card">
        <header class="sb-head">
          <div><span class="eyebrow" data-ref="theirsEyebrow">Rakibin tahminleri</span><h3 data-ref="theirsTitle"></h3></div>
          <span class="sb-count" data-ref="theirsCount"></span>
        </header>
        <div class="sb-target mine"><span data-ref="theirsTargetLabel">Senin sayın</span><b data-ref="theirsTarget"></b></div>
        <ol class="sb-log" data-ref="theirsLog"></ol>
      </section>
    </div>
  </div>`;

  /* ---------- yardımcılar ---------- */
  const isSpectator = () => !V.sides.some((s) => s.id === api.me);
  const me = () => V.sides[0];
  const opp = () => V.sides[1];
  const meReady = () => !isSpectator() && me().ready;
  const hidden = () => '●'.repeat(V.digits);

  function activeInput() {
    if (!V || isSpectator()) return null;
    if (V.phase === 'secret' && !meReady()) return 'secret';
    if (V.phase === 'race') return 'guess';
    return null;
  }

  function getInput(which) { return which === 'secret' ? secretInput : guessInput; }
  function setInput(which, v) {
    if (which === 'secret') secretInput = v;
    else guessInput = v;
  }

  function addDigit(which, d) {
    const cur = getInput(which);
    if (cur.length >= V.digits) return;
    if (cur.includes(d)) return api.toast('Rakamlar farklı olmalı.');
    if (!cur && d === '0') return api.toast('Sayı 0 ile başlayamaz.');
    setInput(which, cur + d);
    api.sfx.click();
    renderInputs();
  }

  function backspace(which) {
    setInput(which, getInput(which).slice(0, -1));
    renderInputs();
  }

  function randomNumber() {
    const pool = [...'0123456789'];
    let out = '';
    for (let k = 0; k < V.digits; k++) {
      const choices = k === 0 ? pool.filter((d) => d !== '0') : pool;
      const d = choices[Math.floor(Math.random() * choices.length)];
      out += d;
      pool.splice(pool.indexOf(d), 1);
    }
    return out;
  }

  function submit(which) {
    const v = getInput(which);
    if (v.length !== V.digits) {
      api.bump(which === 'secret' ? r.secretDigits : r.guessDigits, 'shake');
      return api.toast(`${V.digits} rakam yazmalısın.`);
    }
    if (which === 'secret') {
      api.send({ a: 'secret', value: v });
    } else {
      api.send({ a: 'guess', value: v });
      guessInput = '';
      renderInputs();
    }
    api.sfx.click();
  }

  /* ---------- çizim ---------- */
  function buildPad(el, which) {
    for (const d of [...'123456789', '⌫', '0', '✓']) {
      el.append(api.h('button', {
        type: 'button',
        class: d === '⌫' || d === '✓' ? 'fn' : '',
        dataset: { d },
        text: d === '✓' ? (which === 'secret' ? 'Seç' : 'Dene') : d,
      }));
    }
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      const d = b.dataset.d;
      if (d === '⌫') backspace(which);
      else if (d === '✓') submit(which);
      else addDigit(which, d);
    });
  }

  function paintDigits(el, value, { masked = false, active = false } = {}) {
    if (el.children.length !== V.digits) {
      el.innerHTML = '';
      for (let k = 0; k < V.digits; k++) el.append(api.h('span'));
    }
    [...el.children].forEach((box, k) => {
      const ch = value[k] ?? '';
      box.textContent = masked && ch ? '●' : ch;
      box.className = `${ch ? 'full' : ''}${active && k === value.length ? ' caret' : ''}`;
    });
  }

  function paintPad(el, value, enabled) {
    for (const b of el.children) {
      const d = b.dataset.d;
      if (d === '⌫') b.disabled = !enabled || !value;
      else if (d === '✓') b.disabled = !enabled || value.length !== V.digits;
      else b.disabled = !enabled || value.includes(d) || (!value && d === '0') || value.length >= V.digits;
    }
  }

  function renderInputs() {
    if (!V || !r) return;
    if (V.phase === 'secret') {
      const ready = meReady();
      const shown = ready ? me().secret || '' : secretInput;
      paintDigits(r.secretDigits, shown, { active: !ready });
      paintPad(r.secretPad, secretInput, !ready && !isSpectator());
      r.readyBtn.disabled = ready || secretInput.length !== V.digits;
    } else {
      const enabled = V.phase === 'race' && !isSpectator();
      paintDigits(r.guessDigits, guessInput, { active: enabled });
      paintPad(r.guessPad, guessInput, enabled);
      r.guessBtn.disabled = !enabled || guessInput.length !== V.digits;
    }
  }

  function feedback(g) {
    const box = api.h('span', { class: 'sb-fb' });
    if (g.plus === V.digits) {
      box.append(api.h('b', { class: 'win', text: `🎯 +${g.plus}` }));
      return box;
    }
    if (g.plus) box.append(api.h('b', { class: 'plus', text: `+${g.plus}` }));
    if (g.minus) box.append(api.h('b', { class: 'minus', text: `−${g.minus}` }));
    if (!g.plus && !g.minus) box.append(api.h('b', { class: 'zero', text: '0' }));
    return box;
  }

  function renderLog(ol, guesses, { useNotes }) {
    ol.innerHTML = '';
    if (!guesses.length) {
      ol.append(api.h('li', { class: 'empty', text: 'Henüz tahmin yok…' }));
      return;
    }
    guesses.map((g, idx) => ({ g, idx })).reverse().forEach(({ g, idx }, k) => {
      const digits = api.h('span', { class: 'sb-val' });
      for (const ch of g.value) {
        const n = useNotes ? notes[Number(ch)] : 0;
        digits.append(api.h('i', { class: n === 1 ? 'no' : n === 2 ? 'yes' : '', text: ch }));
      }
      ol.append(api.h('li', { class: k === 0 ? 'latest' : '' }, api.h('span', { class: 'sb-n', text: `#${idx + 1}` }), digits, feedback(g)));
    });
  }

  function renderNotes() {
    [...r.notes.children].forEach((b, d) => {
      b.className = notes[d] === 1 ? 'no' : notes[d] === 2 ? 'yes' : '';
    });
  }

  function renderSecretView() {
    const spec = isSpectator();
    const ready = meReady();
    r.secretTitle.textContent = spec ? 'Oyuncular gizli sayılarını seçiyor' : ready ? 'Sayın hazır!' : 'Gizli sayını belirle';
    r.secretHelp.textContent = `${V.digits} haneli olsun, rakamları birbirinden farklı olsun ve 0 ile başlamasın. Rakibin bu sayıyı bulmaya çalışacak.`;
    r.secretDigits.hidden = spec;
    r.secretPad.hidden = spec || ready;
    r.randomBtn.hidden = spec || ready;
    r.readyBtn.hidden = spec;
    r.readyBtn.classList.toggle('done', ready);
    const readyCount = V.sides.filter((s) => s.ready).length;
    r.readyBtn.textContent = ready ? `✓ Hazırsın · rakip bekleniyor (${readyCount}/2)` : `Hazırım! (${readyCount}/2)`;
    r.editBtn.hidden = !ready;
    r.readyList.innerHTML = '';
    for (const s of V.sides) {
      r.readyList.append(api.h('li', { class: s.ready ? 'ready' : '' }, api.h('span', { text: s.name + (s.id === api.me ? ' (sen)' : '') }), api.h('span', { text: s.ready ? '✓ hazır' : 'seçiyor…' })));
    }
    renderInputs();
  }

  function renderRace() {
    const spec = isSpectator();
    const a = me();
    const b = opp();
    const over = V.phase === 'over';
    r.mineEyebrow.textContent = spec ? `${a.name} tahminleri` : 'Senin tahminlerin';
    r.mineTitle.textContent = spec ? `${b.name} sayısını arıyor` : 'Rakibin sayısını bul';
    r.mineCount.textContent = `${a.guesses.length} tahmin`;
    r.mineTargetLabel.textContent = spec ? `${b.name} sayısı` : 'Rakibin sayısı';
    r.mineTarget.textContent = b.secret ?? hidden();
    r.theirsEyebrow.textContent = spec ? `${b.name} tahminleri` : 'Rakibin tahminleri';
    r.theirsTitle.textContent = spec ? `${a.name} sayısını arıyor` : `${b.name} senin sayını arıyor`;
    r.theirsCount.textContent = `${b.guesses.length} tahmin`;
    r.theirsTargetLabel.textContent = spec ? `${a.name} sayısı` : 'Senin sayın';
    r.theirsTarget.textContent = a.secret ?? hidden();
    r.guessArea.hidden = spec || over;
    r.notesBox.hidden = spec;
    renderNotes();
    renderLog(r.mineLog, a.guesses, { useNotes: !spec });
    renderLog(r.theirsLog, b.guesses, { useNotes: false });
    renderInputs();
  }

  function onKey(e) {
    if ((e.target instanceof Element && e.target.closest('input, textarea')) || e.ctrlKey || e.metaKey || e.altKey) return;
    const which = activeInput();
    if (!which) return;
    if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      addDigit(which, e.key);
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      backspace(which);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      submit(which);
    }
  }

  KK.register({
    id: 'sayi-bulmaca',
    accent: '#17845a',
    accentSoft: '#dcf2e7',
    icon: `<svg viewBox="0 0 120 80" aria-hidden="true">
      ${['4', '8', '2', '7'].map((d, k) => `<rect x="${10 + k * 22}" y="14" width="18" height="24" rx="4" fill="#fff" stroke="#a8dcc2" stroke-width="2"/><text x="${19 + k * 22}" y="32" text-anchor="middle" font-family="Segoe UI, sans-serif" font-weight="800" font-size="15" fill="#1d2230">${d}</text>`).join('')}
      <rect x="14" y="48" width="30" height="18" rx="9" fill="#17845a"/><text x="29" y="61" text-anchor="middle" font-family="Segoe UI, sans-serif" font-weight="800" font-size="12" fill="#fff">+2</text>
      <rect x="50" y="48" width="30" height="18" rx="9" fill="#d9721c"/><text x="65" y="61" text-anchor="middle" font-family="Segoe UI, sans-serif" font-weight="800" font-size="12" fill="#fff">−1</text>
      <circle cx="101" cy="56" r="10" fill="#ffd43b"/><text x="101" y="61" text-anchor="middle" font-family="Segoe UI, sans-serif" font-weight="900" font-size="13" fill="#1d2230">?</text>
    </svg>`,

    mount(root, a) {
      api = a;
      root.innerHTML = TEMPLATE;
      r = api.refs(root);
      buildPad(r.secretPad, 'secret');
      buildPad(r.guessPad, 'guess');
      for (let d = 0; d < 10; d++) {
        r.notes.append(api.h('button', {
          type: 'button',
          text: d,
          onclick: () => {
            notes[d] = (notes[d] + 1) % 3;
            renderNotes();
            if (V) renderLog(r.mineLog, me().guesses, { useNotes: !isSpectator() });
          },
        }));
      }
      r.randomBtn.addEventListener('click', () => { secretInput = randomNumber(); api.sfx.click(); renderInputs(); });
      r.readyBtn.addEventListener('click', () => submit('secret'));
      r.editBtn.addEventListener('click', () => { secretInput = me().secret || ''; api.send({ a: 'edit' }); });
      r.guessBtn.addEventListener('click', () => submit('guess'));
      document.addEventListener('keydown', onKey);
    },

    render(view) {
      const prevPhase = V?.phase;
      V = view;
      if (V.phase !== phaseKey) {
        phaseKey = V.phase;
        guessInput = '';
        if (prevPhase && V.phase === 'race') api.sfx.go();
      }
      const inSecret = V.phase === 'secret';
      r.secretView.hidden = !inSecret;
      r.raceView.hidden = inSecret;
      if (inSecret) renderSecretView();
      else renderRace();
    },

    onFx(fx) {
      if (fx.kind !== 'guess' || !V) return;
      if (fx.by === api.me) {
        if (fx.plus || fx.minus) api.sfx.plus();
        else api.sfx.miss();
        api.bump(r.mineLog.firstElementChild, 'flash');
      } else {
        api.sfx.tick();
        api.bump(r.theirsLog.firstElementChild, 'flash');
        if (!isSpectator() && fx.plus === V.digits - 1) api.toast('Dikkat! Rakip çok yaklaştı.');
      }
    },

    unmount() {
      document.removeEventListener('keydown', onKey);
      V = null;
      r = null;
      phaseKey = '';
      secretInput = '';
      guessInput = '';
      notes = new Array(10).fill(0);
    },
  });
})();
