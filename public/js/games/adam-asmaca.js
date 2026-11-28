/* Adam Asmaca Düellosu — tarayıcı modülü */
(() => {
  'use strict';

  const VALID = /^[ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ ]*$/u;
  const upper = (s) => String(s || '').toLocaleUpperCase('tr');

  let api = null;
  let r = null;
  let V = null;
  let phaseKey = '';

  const MAN = `
  <svg viewBox="0 0 120 140" class="aa-man" aria-hidden="true">
    <path class="g" d="M8 132h64M26 132V8h56v18"/>
    <circle data-p="1" cx="82" cy="38" r="12"/>
    <path data-p="2" d="M82 50v38"/>
    <path data-p="3" d="M82 60l-17 15"/>
    <path data-p="4" d="M82 60l17 15"/>
    <path data-p="5" d="M82 88l-14 24"/>
    <path data-p="6" d="M82 88l14 24"/>
    <path data-p="7" d="M75 33l5 5M80 33l-5 5M84 33l5 5M89 33l-5 5"/>
  </svg>`;

  const TEMPLATE = `
  <div class="aa-wrap">
    <div class="aa-score card" data-ref="scoreBar"></div>

    <section class="aa-word card" data-ref="wordView">
      <span class="eyebrow" data-ref="wordEyebrow"></span>
      <h3 data-ref="wordTitle">Rakibine bir kelime yaz</h3>
      <div class="stack" data-ref="wordForm">
        <p class="muted">3–20 harf, sadece Türkçe harfler. Birden fazla kelime de olabilir (ör. “KURU FASULYE”).</p>
        <input class="input aa-input" data-ref="wordInput" maxlength="20" autocomplete="off" spellcheck="false" placeholder="ör. KAPLUMBAĞA">
        <input class="input" data-ref="hintInput" maxlength="24" autocomplete="off" placeholder="İpucu (isteğe bağlı): Hayvan">
        <div class="aa-row">
          <button class="btn" type="button" data-ref="randomBtn">Rastgele kelime ver</button>
          <button class="btn primary" type="button" data-ref="readyBtn">Hazırım</button>
        </div>
      </div>
      <div class="aa-mine" data-ref="wordDone">
        <span class="muted small">Rakibine yazdığın kelime</span>
        <b data-ref="myWord"></b>
        <span class="muted small" data-ref="myHint"></span>
        <button class="btn ghost small" type="button" data-ref="editBtn">Düzenle</button>
      </div>
      <ul class="aa-ready" data-ref="readyList"></ul>
    </section>

    <div class="aa-race" data-ref="raceView">
      <section class="aa-side mine card">
        <header class="aa-head">
          <div><span class="eyebrow" data-ref="mineEyebrow">Senin tahminin</span><h3 data-ref="mineTitle">Rakibinin kelimesi</h3></div>
          <span class="aa-hint" data-ref="mineHint"></span>
        </header>
        <div class="aa-play"><div data-ref="mineMan">${MAN}</div><div class="aa-tiles" data-ref="mineTiles"></div></div>
        <p class="aa-lives" data-ref="mineLives"></p>
        <div class="aa-keys" data-ref="keys"></div>
        <form class="aa-solve" data-ref="solveForm" autocomplete="off">
          <input class="input" data-ref="solveInput" maxlength="20" spellcheck="false" placeholder="Kelimeyi biliyorsan yaz (yanlışsa 2 hak gider)">
          <button class="btn" type="submit">Tahmin et</button>
        </form>
      </section>

      <section class="aa-side theirs card">
        <header class="aa-head">
          <div><span class="eyebrow" data-ref="theirsEyebrow">Rakibin</span><h3 data-ref="theirsTitle">Senin kelimende</h3></div>
          <span class="aa-hint" data-ref="theirsHint"></span>
        </header>
        <div class="aa-play"><div data-ref="theirsMan">${MAN}</div><div class="aa-tiles" data-ref="theirsTiles"></div></div>
        <p class="aa-lives" data-ref="theirsLives"></p>
        <div class="aa-used" data-ref="theirsUsed"></div>
      </section>
    </div>

    <div class="aa-result card" data-ref="resultBox"></div>
  </div>`;

  const isPlayer = () => V.sides.some((s) => s.id === api.me);
  const mine = () => V.sides[0];
  const theirs = () => V.sides[1];

  /* ---------- çizim yardımcıları ---------- */
  function paintMan(holder, wrong) {
    holder.querySelectorAll('[data-p]').forEach((el) => el.classList.toggle('on', Number(el.dataset.p) <= wrong));
    holder.classList.toggle('dead', wrong >= V.maxWrong);
  }

  function paintTiles(el, text, cls = () => '') {
    el.innerHTML = '';
    let word = api.h('span', { class: 'aa-w' });
    [...text].forEach((ch, i) => {
      if (ch === ' ') {
        el.append(word);
        word = api.h('span', { class: 'aa-w' });
        return;
      }
      word.append(api.h('span', { class: `aa-tile ${ch === '_' ? 'blank' : ''} ${cls(ch, i)}`, text: ch === '_' ? '' : ch }));
    });
    el.append(word);
  }

  function lives(side) {
    const left = V.maxWrong - side.wrong;
    return `${'♥'.repeat(Math.max(0, left))}${'♡'.repeat(Math.min(V.maxWrong, side.wrong))}  ·  ${left} hak kaldı`;
  }

  /* ---------- bölümler ---------- */
  function renderScore() {
    const [a, b] = V.sides;
    r.scoreBar.innerHTML = '';
    r.scoreBar.append(
      api.h('div', { class: 'aa-pl' }, api.h('span', { text: a.name + (a.id === api.me ? ' (sen)' : '') }), api.h('b', { text: a.wins })),
      api.h('div', { class: 'aa-mid' }, api.h('span', { class: 'eyebrow', text: `Tur ${V.round}` }), api.h('small', { text: `İlk ${V.target} turu alan kazanır` })),
      api.h('div', { class: 'aa-pl right' }, api.h('b', { text: b.wins }), api.h('span', { text: b.name + (b.id === api.me ? ' (sen)' : '') })),
    );
  }

  function renderWord() {
    const player = isPlayer();
    const ready = player && mine().ready;
    r.wordEyebrow.textContent = `Tur ${V.round}`;
    r.wordTitle.textContent = !player ? 'Oyuncular kelimelerini yazıyor…' : ready ? 'Kelimen hazır!' : 'Rakibine bir kelime yaz';
    r.wordForm.hidden = !player || ready;
    r.wordDone.hidden = !ready;
    if (ready) {
      r.myWord.textContent = mine().written || '';
      r.myHint.textContent = mine().writtenHint ? `İpucu: ${mine().writtenHint}` : 'İpucu yok';
    }
    r.readyList.innerHTML = '';
    for (const s of V.sides) {
      r.readyList.append(api.h('li', { class: s.ready ? 'ready' : '' }, api.h('span', { text: s.name + (s.id === api.me ? ' (sen)' : '') }), api.h('span', { text: s.ready ? '✓ hazır' : 'yazıyor…' })));
    }
    validateWordInput();
  }

  function validateWordInput() {
    const v = r.wordInput.value.trim();
    const ok = VALID.test(v) && v.replace(/ /g, '').length >= 3;
    r.wordInput.classList.toggle('bad', !!v && !VALID.test(v));
    r.readyBtn.disabled = !ok;
  }

  function renderRace() {
    const player = isPlayer();
    const a = mine();
    const b = theirs();
    const reveal = ['roundEnd', 'over'].includes(V.phase);

    // Sol: benim çözdüğüm kelime (izleyici için 1. oyuncu)
    r.mineEyebrow.textContent = player ? 'Senin tahminin' : `${a.name} çözüyor`;
    r.mineTitle.textContent = player ? 'Rakibinin kelimesi' : `${b.name} kelimesi`;
    r.mineHint.textContent = a.hint ? `İpucu: ${a.hint}` : '';
    r.mineHint.hidden = !a.hint;
    const myGuessed = new Set(a.guessed);
    paintTiles(r.mineTiles, a.masked, (ch) => (reveal && !myGuessed.has(ch) ? 'missed' : ''));
    paintMan(r.mineMan, a.wrong);
    r.mineLives.textContent = lives(a);

    const found = new Set([...a.masked].filter((ch) => ch !== '_' && ch !== ' '));
    for (const key of r.keys.children) {
      const l = key.dataset.l;
      const used = myGuessed.has(l);
      key.className = `aa-key${used ? (found.has(l) ? ' hit' : ' miss') : ''}`;
      key.disabled = !player || used || V.phase !== 'race';
    }
    r.keys.hidden = !player;
    r.solveForm.hidden = !player || V.phase !== 'race';

    // Sağ: rakibin benim kelimemdeki ilerlemesi
    r.theirsEyebrow.textContent = player ? 'Rakibin' : `${b.name} çözüyor`;
    r.theirsTitle.textContent = player ? `${b.name}, senin kelimende` : `${a.name} kelimesi`;
    r.theirsHint.textContent = b.hint ? `İpucu: ${b.hint}` : '';
    r.theirsHint.hidden = !b.hint;
    const theirGuessed = new Set(b.guessed);
    if (player && a.written) {
      paintTiles(r.theirsTiles, a.written, (ch) => (theirGuessed.has(ch) ? 'found' : 'hidden-l'));
    } else {
      paintTiles(r.theirsTiles, b.masked);
    }
    paintMan(r.theirsMan, b.wrong);
    r.theirsLives.textContent = lives(b);
    r.theirsUsed.innerHTML = '';
    for (const l of b.guessed) {
      const hit = (player && a.written ? a.written : b.masked).includes(l);
      r.theirsUsed.append(api.h('span', { class: hit ? 'hit' : 'miss', text: l }));
    }
    if (b.wrongSolves.length) r.theirsUsed.append(api.h('small', { class: 'muted', text: `Yanlış kelime tahmini: ${b.wrongSolves.join(', ')}` }));
  }

  function renderResult() {
    const res = V.lastResult;
    r.resultBox.hidden = !res;
    if (!res) return;
    const iWon = res.winnerId && res.winnerId === api.me;
    const loserName = V.sides.find((s) => s.id !== res.winnerId)?.name;
    const how = {
      solved: `${res.winnerName} kelimeyi buldu ve turu aldı!`,
      hanged: `${loserName} asıldı, turu ${res.winnerName} aldı.`,
      timeout: 'Süre doldu, tur berabere.',
    }[res.how];
    r.resultBox.className = `aa-result card${iWon ? ' win' : ''}`;
    r.resultBox.innerHTML = '';
    r.resultBox.append(
      api.h('h3', { text: how }),
      api.h('p', { class: 'muted', text: res.words.map((w) => `${w.by} yazdı: ${w.word}`).join(' · ') }),
    );
  }

  /* ---------- etkileşim ---------- */
  function guessLetter(l) {
    if (!V || V.phase !== 'race' || !isPlayer()) return;
    if (mine().guessed.includes(l)) return;
    api.send({ a: 'letter', l });
  }

  function onKey(e) {
    if (!V || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof Element && e.target.closest('input, textarea')) return;
    if (e.key.length !== 1) return;
    const l = upper(e.key);
    if (V.alphabet.includes(l)) {
      e.preventDefault();
      guessLetter(l);
    }
  }

  KK.register({
    id: 'adam-asmaca',
    accent: '#3c7d2f',
    accentSoft: '#e4f2df',
    icon: `<svg viewBox="0 0 120 80" aria-hidden="true">
      <path d="M10 72h40M22 72V8h30v10" stroke="#1d2230" stroke-width="4" fill="none" stroke-linecap="round"/>
      <circle cx="52" cy="26" r="8" fill="none" stroke="#1d2230" stroke-width="3.5"/>
      <path d="M52 34v18M52 40l-8 8M52 40l8 8M52 52l-7 12M52 52l7 12" stroke="#1d2230" stroke-width="3.5" stroke-linecap="round"/>
      ${['K', '', 'P', '', 'U'].map((ch, k) => `<rect x="${68 + k * 9}" y="50" width="7" height="12" rx="2" fill="${ch ? '#3c7d2f' : '#fff'}" stroke="#3c7d2f"/>${ch ? `<text x="${71.5 + k * 9}" y="59" text-anchor="middle" font-family="Segoe UI, sans-serif" font-weight="800" font-size="7" fill="#fff">${ch}</text>` : ''}`).join('')}
    </svg>`,

    mount(root, a) {
      api = a;
      root.innerHTML = TEMPLATE;
      r = api.refs(root);
      r.wordInput.addEventListener('input', () => {
        const pos = r.wordInput.selectionStart;
        r.wordInput.value = upper(r.wordInput.value);
        r.wordInput.setSelectionRange(pos, pos);
        validateWordInput();
      });
      r.wordInput.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !r.readyBtn.disabled) r.readyBtn.click(); });
      r.readyBtn.addEventListener('click', () => {
        api.send({ a: 'word', word: r.wordInput.value, hint: r.hintInput.value });
        api.sfx.click();
      });
      r.randomBtn.addEventListener('click', () => { api.send({ a: 'word', random: true }); api.sfx.click(); });
      r.editBtn.addEventListener('click', () => {
        r.wordInput.value = mine().written || '';
        r.hintInput.value = mine().writtenHint || '';
        api.send({ a: 'edit' });
      });
      r.solveInput.addEventListener('input', () => {
        const pos = r.solveInput.selectionStart;
        r.solveInput.value = upper(r.solveInput.value);
        r.solveInput.setSelectionRange(pos, pos);
      });
      r.solveForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const word = r.solveInput.value.trim();
        if (!word) return;
        api.send({ a: 'solve', word });
        r.solveInput.value = '';
      });
      for (const l of 'ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ') {
        r.keys.append(api.h('button', { type: 'button', class: 'aa-key', dataset: { l }, text: l, onclick: () => guessLetter(l) }));
      }
      document.addEventListener('keydown', onKey);
    },

    render(view) {
      const prev = V?.phase;
      V = view;
      const key = `${V.phase}|${V.round}`;
      if (key !== phaseKey) {
        phaseKey = key;
        if (V.phase === 'word') {
          r.wordInput.value = '';
          r.hintInput.value = '';
          setTimeout(() => { if (V?.phase === 'word' && isPlayer() && !mine().ready) r.wordInput.focus(); }, 50);
        }
        if (prev && V.phase === 'race') api.sfx.go();
      }
      const inWord = V.phase === 'word';
      r.wordView.hidden = !inWord;
      r.raceView.hidden = inWord;
      renderScore();
      if (inWord) renderWord();
      else renderRace();
      renderResult();
    },

    onFx(fx) {
      if (!V) return;
      const mineFx = fx.by === api.me;
      if (fx.kind === 'letter') {
        if (mineFx) (fx.hit ? api.sfx.plus : api.sfx.miss)();
        else api.sfx.tick();
      } else if (fx.kind === 'solve' && !fx.ok) {
        api.sfx.miss();
        api.toast(mineFx ? 'Yanlış tahmin! 2 hak gitti.' : 'Rakibin kelimeyi yanlış tahmin etti.');
      } else if (fx.kind === 'round') {
        if (fx.winner === api.me) api.sfx.found();
        else if (fx.winner) api.sfx.lose();
      }
    },

    unmount() {
      document.removeEventListener('keydown', onKey);
      V = null;
      r = null;
      phaseKey = '';
    },
  });
})();
