/* Kâğıt Kalem — tarayıcı çekirdeği
 * Bağlantı, oturum, ana sayfa, lobi, ortak üst bar, geri sayım ve oyun sonu paneli burada.
 * Her oyun public/js/games/ altında KK.register({...}) ile kendini kaydeder:
 *   mount(root, api)  render(view, state)  onFx(fx)  tick(now)  unmount()
 */
(() => {
  'use strict';

  const KK = (window.KK = { games: {}, register(mod) { this.games[mod.id] = mod; } });
  const $ = (id) => document.getElementById(id);

  /* ---------------- DOM yardımcıları ---------------- */
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'html') el.innerHTML = v;
        else if (k === 'style') el.style.cssText = v;
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }

  function refs(root) {
    const out = {};
    root.querySelectorAll('[data-ref]').forEach((el) => { out[el.dataset.ref] = el; });
    return out;
  }

  function bump(el, cls = 'bump') {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth; // animasyonu yeniden başlat
    el.classList.add(cls);
  }

  const tag = (text, kind = '') => h('span', { class: `tag ${kind}`, text });

  let toastTimer = 0;
  function toast(text, kind = '') {
    const t = $('toast');
    t.textContent = text;
    t.className = `toast show ${kind}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.className = 'toast'; }, 2800);
  }

  const PLAYER_COLORS = ['#2c50cf', '#d4433a', '#17845a', '#d9721c', '#7a4fd0', '#1f6f8b', '#b8418a', '#8a6d1c', '#3c7d2f', '#555c6e'];
  const playerColor = (i) => PLAYER_COLORS[i % PLAYER_COLORS.length];

  /* ---------------- Kayıt ---------------- */
  const store = {
    get name() { return localStorage.getItem('kk.name') || ''; },
    set name(v) { localStorage.setItem('kk.name', v); },
    // Oturum sekmeye özel: aynı tarayıcıda iki sekmeyle iki oyuncu olunabilir.
    get session() {
      try { return JSON.parse(sessionStorage.getItem('kk.session')); } catch { return null; }
    },
    set session(v) {
      if (v) sessionStorage.setItem('kk.session', JSON.stringify(v));
      else sessionStorage.removeItem('kk.session');
    },
    get muted() { return localStorage.getItem('kk.muted') === '1'; },
    set muted(v) { localStorage.setItem('kk.muted', v ? '1' : '0'); },
  };

  /* ---------------- Ses ---------------- */
  let audioCtx = null;
  const ac = () => (audioCtx ||= new (window.AudioContext || window.webkitAudioContext)());

  function tone(freq, dur = 0.08, type = 'sine', vol = 0.07, delay = 0) {
    if (store.muted) return;
    try {
      const ctx = ac();
      const t = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    } catch { /* ses yok */ }
  }

  function noise(dur = 0.3, vol = 0.12, cutoff = 800, delay = 0) {
    if (store.muted) return;
    try {
      const ctx = ac();
      const len = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = cutoff;
      const gain = ctx.createGain();
      gain.gain.value = vol;
      src.connect(filter).connect(gain).connect(ctx.destination);
      src.start(ctx.currentTime + delay);
    } catch { /* ses yok */ }
  }

  const sfx = {
    click: () => tone(420, 0.05, 'sine', 0.05),
    fill: () => tone(560 + Math.random() * 140, 0.045, 'triangle', 0.06),
    miss: () => tone(190, 0.14, 'sawtooth', 0.04),
    tick: () => tone(660, 0.09, 'square', 0.04),
    go: () => tone(990, 0.2, 'square', 0.05),
    plus: () => tone(740, 0.08, 'triangle', 0.06),
    found: () => [523, 659, 784, 1047].forEach((f, k) => tone(f, 0.16, 'triangle', 0.08, k * 0.08)),
    win: () => [523, 659, 784, 1047, 1319].forEach((f, k) => tone(f, 0.24, 'triangle', 0.09, k * 0.11)),
    lose: () => [392, 330, 262].forEach((f, k) => tone(f, 0.22, 'triangle', 0.07, k * 0.14)),
    boom: () => { noise(0.45, 0.35, 700); tone(70, 0.3, 'sine', 0.12); },
    splash: () => noise(0.22, 0.12, 2400),
    sunk: () => { noise(0.7, 0.4, 500); [392, 523, 659].forEach((f, k) => tone(f, 0.18, 'triangle', 0.07, 0.2 + k * 0.09)); },
    alarm: () => [880, 660, 880, 660].forEach((f, k) => tone(f, 0.12, 'square', 0.04, k * 0.13)),
  };

  /* ---------------- Bağlantı ---------------- */
  let ws = null;
  let retry = 0;
  let queued = [];

  function connect() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${proto}//${location.host}`);
    ws.addEventListener('open', () => {
      retry = 0;
      $('conn').hidden = true;
      const s = store.session;
      if (s) ws.send(JSON.stringify({ t: 'join', code: s.code, token: s.token, name: store.name }));
      for (const m of queued) ws.send(JSON.stringify(m));
      queued = [];
    });
    ws.addEventListener('message', (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      onMessage(m);
    });
    ws.addEventListener('close', (e) => {
      if (e.code === 4001) {
        goHome();
        toast('Bu odaya başka bir sekmeden bağlanıldı.', 'error');
      }
      if (store.session) $('conn').hidden = false;
      setTimeout(connect, Math.min(5000, 400 * 2 ** retry++));
    });
  }

  function send(msg, { queue = false } = {}) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
      return true;
    }
    if (queue) queued.push(msg);
    return false;
  }

  function onMessage(m) {
    if (m.t === 'joined') {
      store.session = { code: m.code, token: m.token };
      history.replaceState(null, '', `/?oda=${m.code}`);
      showScreen('room');
      if (m.spectator) toast('Oyun sürüyor ya da oda dolu, izleyici olarak katıldın.');
    } else if (m.t === 'state') {
      applyState(m);
    } else if (m.t === 'fx') {
      if (m.kind === 'left') toast(`${m.name} odadan ayrıldı.`);
      else if (mounted?.mod.onFx) mounted.mod.onFx(m);
    } else if (m.t === 'chatlog') {
      $('chatList').innerHTML = '';
      if (!m.list.length) $('chatList').append(h('li', { class: 'empty', text: 'Henüz mesaj yok. İlk sen yaz!' }));
      for (const entry of m.list) addChat(entry, false);
    } else if (m.t === 'chat') {
      addChat(m.msg, true);
    } else if (m.t === 'error') {
      if (m.code === 'no-room') goHome();
      toast(m.msg, 'error');
    }
  }

  /* ---------------- Durum ---------------- */
  let catalog = [];
  const gameInfo = (id) => catalog.find((g) => g.id === id);
  let S = null;
  let clockOffset = 0;
  let mounted = null; // { id, seq, mod }
  let lastCountdownNum = 0;
  let wasFinished = false;
  const serverNow = () => Date.now() + clockOffset;

  const api = {
    send: (a) => send({ ...a, t: 'act' }), // mesaj türü her zaman en son: oyun alanları ezemez
    sync: () => send({ t: 'sync' }),
    sfx,
    toast,
    bump,
    h,
    refs,
    tag,
    playerColor,
    serverNow,
    get state() { return S; },
    get me() { return S ? S.you : null; },
  };
  KK.api = api;

  function applyState(next) {
    const prev = S;
    S = next;
    clockOffset = next.now - Date.now();
    const info = gameInfo(S.gameId);
    document.title = `${info?.name ?? 'Oyun'} · Kâğıt Kalem`;
    render();
    if (prev && S.finished && !wasFinished) {
      const winners = S.view?.result?.winners || [];
      if (!S.you || winners.includes(S.you) || winners.length === 0) sfx.win();
      else sfx.lose();
    }
    wasFinished = S.finished;
  }

  function render() {
    const info = gameInfo(S.gameId);
    $('gameChip').textContent = info?.name ?? S.gameId;
    $('codeChip').textContent = S.code;
    $('muteBtn').classList.toggle('muted', store.muted);
    const inLobby = S.phase === 'lobby';
    $('lobby').hidden = !inLobby;
    $('stage').hidden = inLobby;
    if (inLobby) {
      unmountGame();
      renderLobby();
      $('statusText').textContent = `Lobi · ${S.players.length}/${info?.players[1] ?? '?'} oyuncu`;
    } else {
      $('statusText').textContent = S.view?.status ?? '';
      renderEnd();
      syncGame();
    }
  }

  function syncGame() {
    const mod = KK.games[S.gameId];
    if (!mod || !S.view) return;
    if (!mounted || mounted.seq !== S.seq || mounted.id !== S.gameId) {
      unmountGame();
      const root = $('gameRoot');
      root.className = `game-root g-${S.gameId}`;
      mod.mount(root, api);
      mounted = { id: S.gameId, seq: S.seq, mod };
    }
    try {
      mod.render(S.view, S);
    } catch (err) {
      console.error('Oyun çizilemedi:', err);
    }
  }

  function unmountGame() {
    if (!mounted) return;
    try { mounted.mod.unmount?.(); } catch { /* yoksay */ }
    $('gameRoot').innerHTML = '';
    mounted = null;
  }

  /* ---------------- Lobi ---------------- */
  function renderLobby() {
    const info = gameInfo(S.gameId) || { name: S.gameId, tagline: '', players: [2, 2], settings: [], howTo: [] };
    const mod = KK.games[S.gameId];
    const host = !!S.you && S.you === S.hostId;
    const [min, max] = info.players;

    $('lobbyGameName').textContent = info.name;
    $('lobbyTagline').textContent = info.tagline;
    const art = $('lobbyArt');
    if (art.dataset.game !== S.gameId) {
      art.dataset.game = S.gameId;
      art.innerHTML = mod?.icon || '';
      art.style.setProperty('--accent-soft', mod?.accentSoft || '#f1ece2');
      const how = $('howTo');
      how.innerHTML = '';
      for (const line of info.howTo) how.append(h('li', { text: line }));
    }
    $('lobbyCode').textContent = S.code;
    $('seatCount').textContent = `· ${S.players.length}/${max}${min !== max ? ` (en az ${min})` : ''}`;

    const seats = $('seats');
    seats.innerHTML = '';
    const shown = min === max ? max : Math.min(max, S.players.length + 1);
    for (let i = 0; i < Math.max(shown, S.players.length); i++) {
      const p = S.players[i];
      const li = h(
        'li',
        { class: p ? 'seat' : 'seat empty' },
        h('span', { class: 'seat-dot', style: p ? `background:${playerColor(i)}` : '' }),
        h('span', { class: 'seat-name', text: p ? p.name : S.players.length < min ? 'Oyuncu bekleniyor…' : 'Bir kişi daha katılabilir…' }),
      );
      if (p) {
        if (p.id === S.you) li.append(tag('sen', 'you'));
        if (p.id === S.hostId) li.append(tag('oda sahibi'));
        if (!p.connected) li.append(tag('bağlantı koptu', 'warn'));
      }
      seats.append(li);
    }
    $('sitBtn').hidden = !(!S.you && S.players.length < max);

    renderSettings(info, host);

    const enough = S.players.length >= min;
    const start = $('startBtn');
    start.hidden = !host;
    start.disabled = !enough || !S.players.every((p) => p.connected);
    start.textContent = enough ? 'Oyunu başlat' : `En az ${min} oyuncu gerekli`;
    let note = host ? (enough ? '' : 'Kodu ya da davet linkini arkadaşlarına gönder.') : S.you ? 'Oyunu oda sahibi başlatacak.' : 'İzleyici olarak buradasın.';
    if (S.spectators) note += ` ${S.spectators} izleyici var.`;
    $('lobbyNote').textContent = note.trim();
  }

  function renderSettings(info, host) {
    const box = $('settingsBox');
    box.innerHTML = '';
    box.hidden = !info.settings.length;
    if (!info.settings.length) return;
    box.append(h('h4', { class: 'sub' }, 'Ayarlar ', h('small', { text: host ? '' : '· oda sahibi değiştirebilir' })));
    const patch = (key, value) => send({ t: 'settings', patch: { [key]: value } });

    for (const item of info.settings) {
      const value = S.settings[item.key];
      if (item.type === 'toggle') {
        const input = h('input', { type: 'checkbox', disabled: !host });
        input.checked = !!value;
        input.addEventListener('change', () => patch(item.key, input.checked));
        box.append(h('label', { class: 'toggle' }, input, item.label));
      } else if (item.type === 'choice') {
        const seg = h('div', { class: 'seg' });
        for (const o of item.options) {
          seg.append(h('button', { type: 'button', class: o.value === value ? 'on' : '', disabled: !host, text: o.label, onclick: () => patch(item.key, o.value) }));
        }
        box.append(h('div', { class: 'setting' }, h('span', { class: 'setting-label', text: item.label }), seg));
      } else if (item.type === 'multi') {
        const chips = h('div', { class: 'chips' });
        for (const o of item.options) {
          const on = value.includes(o.value);
          chips.append(
            h('button', {
              type: 'button',
              class: on ? 'on' : '',
              disabled: !host,
              text: o.label,
              onclick: () => {
                const next = on ? value.filter((v) => v !== o.value) : [...value, o.value];
                if (next.length < (item.min ?? 1)) return toast(`En az ${item.min} tane seçmelisin.`);
                if (next.length > (item.max ?? Infinity)) return toast(`En fazla ${item.max} tane seçebilirsin.`);
                patch(item.key, next);
              },
            }),
          );
        }
        box.append(h('div', { class: 'setting' }, h('span', { class: 'setting-label', text: `${item.label} (${value.length})` }), chips));
      }
    }
  }

  /* ---------------- Oyun sonu ---------------- */
  function renderEnd() {
    const panel = $('endPanel');
    const r = S.finished ? S.view?.result : null;
    panel.hidden = !r;
    if (!r) return;
    const winners = r.winners || [];
    const iWon = !!S.you && winners.includes(S.you);
    panel.classList.toggle('win', iWon);
    $('endTrophy').textContent = iWon ? '🏆' : winners.length === 0 ? '🤝' : '🏁';
    $('endTitle').textContent = iWon
      ? winners.length > 1 ? 'Zirveyi paylaştın!' : 'Kazandın!'
      : winners.length === 0 ? 'Berabere!' : `${(r.winnerNames || []).join(', ')} kazandı`;
    $('endText').textContent = r.text || '';
    const votes = S.players.filter((p) => p.rematch).length;
    const meVoted = !!S.players.find((p) => p.id === S.you)?.rematch;
    const min = gameInfo(S.gameId)?.players[0] ?? 2;
    const rb = $('rematchBtn');
    rb.hidden = !S.you;
    rb.disabled = meVoted || S.players.length < min;
    rb.textContent = meVoted ? `Diğerleri bekleniyor (${votes}/${S.players.length})` : `Rövanş! (${votes}/${S.players.length})`;
    $('toLobbyBtn').hidden = S.you !== S.hostId;
  }

  /* ---------------- Zamanlayıcı döngüsü ---------------- */
  function fmtElapsed(ms) {
    const s = ms / 1000;
    if (s < 60) return `${s.toFixed(1)}s`;
    const m = Math.floor(s / 60);
    return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  }

  function tick() {
    requestAnimationFrame(tick);
    if (!S || $('room').hidden) return;
    const now = serverNow();
    const t = S.phase === 'game' && !S.finished ? S.view?.timer : null;
    const timer = $('timer');
    if (t) {
      timer.hidden = false;
      $('timerLabel').textContent = t.label;
      if (t.deadline) {
        const total = t.deadline - (t.start || now);
        const remain = Math.max(0, t.deadline - now);
        $('timerText').textContent = remain >= 60_000 ? fmtElapsed(remain) : `${(remain / 1000).toFixed(1)}s`;
        $('timerBar').style.transform = `scaleX(${total > 0 ? remain / total : 0})`;
        timer.classList.toggle('urgent', remain < 5000);
      } else if (t.since) {
        $('timerText').textContent = fmtElapsed(Math.max(0, now - t.since));
        $('timerBar').style.transform = 'scaleX(0)';
        timer.classList.remove('urgent');
      }
    } else if (!timer.hidden) {
      timer.hidden = true;
    }

    const cd = S.phase === 'game' ? S.view?.countdown : null;
    const overlay = $('countdown');
    if (cd && cd.deadline > now) {
      overlay.hidden = false;
      $('countdownText').textContent = cd.text || '';
      const n = Math.max(1, Math.ceil((cd.deadline - now) / 1000));
      if (n !== lastCountdownNum) {
        lastCountdownNum = n;
        $('countdownNum').textContent = n;
        bump($('countdownNum'), 'pop');
        sfx.tick();
      }
    } else if (!overlay.hidden) {
      overlay.hidden = true;
      lastCountdownNum = 0;
    }

    if (mounted?.mod.tick) {
      try { mounted.mod.tick(now); } catch (err) { console.error(err); }
    }
  }

  /* ---------------- Sohbet ---------------- */
  let chatOpen = false;
  let unread = 0;

  function addChat(entry, live) {
    const list = $('chatList');
    list.querySelector('.empty')?.remove();
    const idx = S ? S.players.findIndex((p) => p.id === entry.id) : -1;
    const mine = !!S && entry.id && entry.id === S.you;
    list.append(
      h('li', { class: mine ? 'me' : '' },
        h('b', { text: entry.name, style: `color:${idx >= 0 ? playerColor(idx) : 'var(--muted)'}` }),
        h('span', { text: entry.text })),
    );
    list.scrollTop = list.scrollHeight;
    if (live && !mine && !chatOpen) {
      unread += 1;
      $('chatBadge').textContent = unread > 9 ? '9+' : unread;
      $('chatBadge').hidden = false;
      tone(880, 0.06, 'sine', 0.04);
    }
  }

  function setChat(open) {
    chatOpen = open;
    $('chat').hidden = !open;
    if (open) {
      unread = 0;
      $('chatBadge').hidden = true;
      $('chatList').scrollTop = $('chatList').scrollHeight;
      $('chatInput').focus();
    }
  }

  /* ---------------- Ekranlar ---------------- */
  function showScreen(name) {
    $('home').hidden = name !== 'home';
    $('room').hidden = name !== 'room';
    if (name === 'room' && !S) {
      $('statusText').textContent = 'Bağlanıyor…';
      $('lobby').hidden = true;
      $('stage').hidden = true;
    }
    window.scrollTo(0, 0);
  }

  function goHome() {
    store.session = null;
    S = null;
    wasFinished = false;
    unmountGame();
    $('countdown').hidden = true;
    setChat(false);
    $('chatList').innerHTML = '';
    history.replaceState(null, '', '/');
    $('codeInput').value = '';
    $('inviteNote').hidden = true;
    document.title = 'Kâğıt Kalem · arkadaşlarınla oyna';
    showScreen('home');
  }

  function leave() {
    if (S && S.you && S.phase === 'game' && !S.finished && !confirm('Oyundan çıkarsan oyun bozulabilir. Emin misin?')) return;
    send({ t: 'leave' });
    goHome();
  }

  async function copyInvite() {
    if (!S) return;
    const link = `${location.origin}/?oda=${S.code}`;
    let ok = false;
    try {
      await navigator.clipboard.writeText(link);
      ok = true;
    } catch {
      // http üzerinden (ör. yerel ağ IP'si) clipboard API kapalı olabilir
      const ta = h('textarea', { style: 'position:fixed;opacity:0' });
      ta.value = link;
      document.body.append(ta);
      ta.select();
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      ta.remove();
    }
    toast(ok ? 'Davet linki kopyalandı!' : link);
  }

  /* ---------------- Ana sayfa ---------------- */
  function needName() {
    const input = $('nameInput');
    const v = input.value.trim();
    if (!v) {
      bump(input, 'shake');
      input.focus();
      toast('Önce adını yaz.');
      return null;
    }
    store.name = v;
    return v;
  }

  function createRoom(gameId) {
    const name = needName();
    if (name) send({ t: 'create', game: gameId, name }, { queue: true });
  }

  function joinRoom() {
    const input = $('codeInput');
    const code = input.value.trim().toUpperCase();
    if (code.length < 4) {
      bump(input, 'shake');
      input.focus();
      return;
    }
    const name = needName();
    if (name) send({ t: 'join', code, name }, { queue: true });
  }

  function gameCard(g) {
    const mod = KK.games[g.id];
    const players = g.players[0] === g.players[1] ? `${g.players[0]} kişi` : `${g.players[0]}–${g.players[1]} kişi`;
    const card = h(
      'div',
      { class: 'game-card', role: 'button', tabindex: '0', style: `--accent:${mod?.accent || '#1d2230'};--accent-soft:${mod?.accentSoft || '#f1ece2'}` },
      h('div', { class: 'art', html: mod?.icon || '' }),
      h('div', null, h('h3', { text: g.name }), h('p', { text: g.tagline })),
      h('div', { class: 'card-meta' }, tag(players), tag(g.minutes), h('span', { class: 'go', text: 'Oda kur →' })),
    );
    card.addEventListener('click', () => createRoom(g.id));
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); createRoom(g.id); } });
    return card;
  }

  function renderHome() {
    const box = $('gameSections');
    box.innerHTML = '';
    const groups = [
      { title: 'İki kişilik düellolar', test: (g) => g.players[1] === 2 },
      { title: 'Grup oyunları', test: (g) => g.players[1] > 2 },
    ];
    for (const group of groups) {
      const games = catalog.filter(group.test);
      if (!games.length) continue;
      box.append(h('section', null,
        h('h2', { class: 'section-title', text: `${group.title} · ${games.length}` }),
        h('div', { class: 'game-grid' }, ...games.map(gameCard))));
    }
  }

  function initHome() {
    const nameInput = $('nameInput');
    const codeInput = $('codeInput');
    nameInput.value = store.name;
    const invite = (new URLSearchParams(location.search).get('oda') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (invite && !store.session) {
      codeInput.value = invite;
      $('inviteCode').textContent = invite;
      $('inviteNote').hidden = false;
      $('joinBtn').classList.add('primary');
    }
    $('joinBtn').addEventListener('click', joinRoom);
    codeInput.addEventListener('input', () => { codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
    codeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') joinRoom(); });
    nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter' && codeInput.value) joinRoom(); });
  }

  function initRoom() {
    $('codeChip').addEventListener('click', copyInvite);
    $('copyLinkBtn').addEventListener('click', copyInvite);
    $('leaveBtn').addEventListener('click', leave);
    $('brandLink').addEventListener('click', (e) => { e.preventDefault(); leave(); });
    $('startBtn').addEventListener('click', () => send({ t: 'start' }));
    $('sitBtn').addEventListener('click', () => send({ t: 'sit' }));
    $('rematchBtn').addEventListener('click', () => send({ t: 'rematch' }));
    $('toLobbyBtn').addEventListener('click', () => send({ t: 'lobby' }));
    $('muteBtn').addEventListener('click', () => {
      store.muted = !store.muted;
      $('muteBtn').classList.toggle('muted', store.muted);
      if (!store.muted) sfx.click();
    });
    $('chatBtn').addEventListener('click', () => setChat(!chatOpen));
    $('chatClose').addEventListener('click', () => setChat(false));
    $('chatForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('chatInput');
      const text = input.value.trim();
      if (!text) return;
      if (send({ t: 'chat', text })) input.value = '';
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && chatOpen) setChat(false);
    });
  }

  async function init() {
    initHome();
    initRoom();
    try {
      catalog = await (await fetch('/api/games')).json();
    } catch {
      toast('Oyun listesi yüklenemedi.', 'error');
    }
    renderHome();
    showScreen(store.session ? 'room' : 'home');
    connect();
    requestAnimationFrame(tick);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
