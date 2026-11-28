'use strict';

/*
 * Casus Kim? (3–10 kişi)
 * Herkes aynı mekânı ve kendine düşen rolü görür; casus mekânı bilmez.
 * Sırayla birbirinize soru sorarsınız (sesli ya da sohbetten).
 * - Herkes turda bir kez suçlama başlatabilir; diğer herkes “evet” derse suçlanan açıklanır.
 * - Casus istediği an mekânı tahmin edebilir: bilirse kazanır, bilemezse kaybeder.
 * - Süre biterse son oylama yapılır; en çok oyu alan açıklanır (beraberlikte casus kazanır).
 * Puan: kasaba kazanırsa casus olmayan herkese +1, casusu suçlayıp yakalatan +1 bonus.
 *       Casus kazanırsa +2, mekânı bilerek kazanırsa +3.
 */

const LOCATIONS = [
  { name: 'Vapur', roles: ['Kaptan', 'Simitçi', 'Martılara simit atan yolcu', 'Çaycı', 'Turist', 'Öğrenci'] },
  { name: 'Berber', roles: ['Berber', 'Çırak', 'Sakal tıraşı olan müşteri', 'Sırada bekleyen', 'Gazete okuyan amca'] },
  { name: 'Düğün salonu', roles: ['Damat', 'Gelin', 'Davulcu', 'Takı töreni sunucusu', 'Halay başı', 'Garson'] },
  { name: 'Kapalıçarşı', roles: ['Halıcı', 'Kuyumcu', 'Pazarlık yapan turist', 'Çaycı', 'Güvenlik görevlisi'] },
  { name: 'Hamam', roles: ['Tellak', 'Natır', 'Müşteri', 'Kasiyer', 'Turist'] },
  { name: 'Kahvehane', roles: ['Ocakçı', 'Okey oynayan emekli', 'Gazete okuyan', 'Muhtar', 'Çırak'] },
  { name: 'Futbol stadyumu', roles: ['Hakem', 'Kaleci', 'Taraftar', 'Çekirdekçi', 'Spiker', 'Teknik direktör'] },
  { name: 'Hastane acil servisi', roles: ['Doktor', 'Hemşire', 'Hasta', 'Hasta yakını', 'Ambulans şoförü'] },
  { name: 'Okul', roles: ['Öğretmen', 'Müdür', 'Hademe', 'Öğrenci', 'Kantinci'] },
  { name: 'Uçak', roles: ['Pilot', 'Kabin memuru', 'Cam kenarı yolcusu', 'Bebeği ağlayan anne', 'İş insanı'] },
  { name: 'Otogar', roles: ['Muavin', 'Bilet satıcısı', 'Valizli yolcu', 'Simitçi', 'Şoför'] },
  { name: 'Plaj', roles: ['Cankurtaran', 'Güneşlenen', 'Dondurmacı', 'Kumdan kale yapan çocuk', 'Mısırcı'] },
  { name: 'Semt pazarı', roles: ['Domatesçi', 'Bağıran satıcı', 'Pazarlık yapan teyze', 'Pazar arabası çeken', 'Zabıta'] },
  { name: 'Sinema', roles: ['Gişe görevlisi', 'Patlamış mısırcı', 'Film eleştirmeni', 'Geç kalan seyirci', 'Makinist'] },
  { name: 'Polis karakolu', roles: ['Komiser', 'Şikâyetçi', 'Şüpheli', 'Avukat', 'Nöbetçi polis'] },
  { name: 'Banka', roles: ['Gişe memuru', 'Şube müdürü', 'Güvenlik', 'Sıra numarası bekleyen', 'Kredi isteyen'] },
  { name: 'Lunapark', roles: ['Bilet satıcısı', 'Pamuk şekerci', 'Dönme dolap görevlisi', 'Korkan çocuk', 'Veli'] },
  { name: 'Gece büfesi', roles: ['Usta', 'Gece çıkışı müşteri', 'Taksici', 'Kasiyer', 'Ayran dağıtan çırak'] },
  { name: 'Televizyon stüdyosu', roles: ['Sunucu', 'Kameraman', 'Yönetmen', 'Konuk ünlü', 'Alkışçı seyirci'] },
  { name: 'Kamp alanı', roles: ['İzci lideri', 'Ateş yakan', 'Çadır kuran', 'Gitar çalan', 'Sivrisinekten şikâyetçi'] },
  { name: 'Uzay istasyonu', roles: ['Komutan', 'Mühendis', 'Bilim insanı', 'Uzay turisti', 'Robot'] },
  { name: 'Korsan gemisi', roles: ['Kaptan', 'Tayfa', 'Papağanlı korsan', 'Esir', 'Gözcü'] },
  { name: 'Sirk', roles: ['Palyaço', 'Akrobat', 'Sihirbaz', 'Hayvan bakıcısı', 'Seyirci'] },
  { name: 'Müze', roles: ['Rehber', 'Güvenlik', 'Restoratör', 'Okul gezisindeki öğrenci', 'Fotoğraf çeken turist'] },
  { name: 'Spor salonu', roles: ['Antrenör', 'Halterci', 'Yeni üye', 'Aynada selfie çeken', 'Resepsiyonist'] },
  { name: 'Kütüphane', roles: ['Kütüphaneci', 'Sessizlik isteyen', 'Sınava çalışan öğrenci', 'Yazar', 'Kitap kurdu'] },
  { name: 'Metro', roles: ['Makinist', 'Ayakta yolcu', 'Kulaklıklı genç', 'Güvenlik', 'Akordeon çalan'] },
  { name: 'Çay bahçesi', roles: ['Garson', 'Tavla oynayan', 'Simitçi', 'Sevgililer', 'Manzara fotoğrafçısı'] },
  { name: 'Restoran mutfağı', roles: ['Şef', 'Bulaşıkçı', 'Garson', 'Stajyer aşçı', 'Restoran müdürü'] },
  { name: 'Noter', roles: ['Noter', 'Kâtip', 'Evini satan', 'Ev alan', 'Tanık'] },
];

const VOTE_MS = 20_000;
const FINAL_MS = 30_000;
const ROUND_END_MS = 10_000;
const MIN_RESUME_MS = 15_000;

function shuffle(list, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function setPhase(g, ctx, phase, ms, next) {
  g.phase = phase;
  g.phaseStart = Date.now();
  if (ms) {
    g.deadline = ctx.schedule(ms, next);
  } else {
    g.deadline = 0;
    ctx.cancel();
  }
}

function startRound(g, ctx) {
  if (g.round >= g.rounds) return finish(g, ctx);
  g.round += 1;
  const pool = LOCATIONS.filter((l) => !g.usedLocations.includes(l.name));
  g.location = pool[ctx.rand(pool.length)];
  g.usedLocations.push(g.location.name);
  const players = [...g.active];
  g.spy = players[ctx.rand(players.length)];
  const roles = shuffle(g.location.roles, ctx.rand);
  g.roles = {};
  players.filter((id) => id !== g.spy).forEach((id, k) => { g.roles[id] = roles[k % roles.length]; });
  g.firstAsker = players[ctx.rand(players.length)];
  g.accused = new Set();
  g.vote = null;
  g.finalVotes = new Map();
  startPlay(g, ctx, g.minutes * 60_000);
}

function startPlay(g, ctx, ms) {
  setPhase(g, ctx, 'play', ms, () => {
    g.finalVotes = new Map();
    setPhase(g, ctx, 'final', FINAL_MS, () => tallyFinal(g, ctx));
  });
}

function eligibleVoters(g) {
  return [...g.active].filter((id) => id !== g.vote.target);
}

function closeVote(g, ctx) {
  const v = g.vote;
  const yes = eligibleVoters(g).every((id) => v.votes.get(id) === true);
  if (yes) return resolve(g, ctx, v.target, 'accuse', v.by);
  ctx.fx({ kind: 'voteFail', target: v.target, name: g.names[v.target] });
  g.vote = null;
  startPlay(g, ctx, Math.max(MIN_RESUME_MS, v.remaining));
}

function tallyFinal(g, ctx) {
  const counts = new Map();
  for (const target of g.finalVotes.values()) counts.set(target, (counts.get(target) || 0) + 1);
  const top = Math.max(0, ...counts.values());
  const leaders = [...counts].filter(([, n]) => n === top).map(([id]) => id);
  if (top > 0 && leaders.length === 1) return resolve(g, ctx, leaders[0], 'final');
  endRound(g, ctx, 'spy', 'tie');
}

function resolve(g, ctx, target, via, accuser) {
  if (target === g.spy) endRound(g, ctx, 'town', via === 'accuse' ? 'caught' : 'caught-final', { accuser, target });
  else endRound(g, ctx, 'spy', 'wrong', { target });
}

function endRound(g, ctx, winner, how, extra = {}) {
  const points = {};
  if (how === 'spy-left') {
    // casus oyundan çıktı: tur puansız geçer
  } else if (winner === 'town') {
    for (const id of g.active) if (id !== g.spy) points[id] = 1;
    if (how === 'caught' && extra.accuser && extra.accuser !== g.spy) points[extra.accuser] += 1;
  } else if (winner === 'spy' && g.active.has(g.spy)) {
    points[g.spy] = how === 'guess-right' ? 3 : 2;
  }
  for (const [id, p] of Object.entries(points)) g.scores[id] += p;
  g.lastResult = {
    round: g.round,
    location: g.location.name,
    spyId: g.spy,
    spyName: g.names[g.spy],
    winner,
    how,
    targetName: extra.target ? g.names[extra.target] : null,
    accuserName: extra.accuser ? g.names[extra.accuser] : null,
    guess: extra.guess || null,
    points: Object.entries(points).map(([id, p]) => ({ name: g.names[id], p })),
  };
  g.vote = null;
  ctx.fx({ kind: 'round', winner, how });
  setPhase(g, ctx, 'roundEnd', ROUND_END_MS, () => startRound(g, ctx));
}

function finish(g, ctx) {
  ctx.cancel();
  g.phase = 'over';
  g.deadline = 0;
  g.finished = true;
  const active = [...g.active];
  const best = Math.max(...active.map((id) => g.scores[id]));
  const winners = active.filter((id) => g.scores[id] === best);
  g.result = {
    winners: winners.length === active.length ? [] : winners,
    text: `${g.rounds} tur bitti. En yüksek puan: ${best} (${winners.map((id) => g.names[id]).join(', ')}).`,
  };
}

function create(ctx, { ids, names, settings }) {
  const g = {
    ids,
    names,
    active: new Set(ids),
    minutes: settings.minutes,
    rounds: settings.rounds,
    phase: 'play',
    phaseStart: 0,
    deadline: 0,
    round: 0,
    location: null,
    spy: null,
    roles: {},
    firstAsker: null,
    accused: new Set(),
    vote: null,
    finalVotes: new Map(),
    scores: Object.fromEntries(ids.map((id) => [id, 0])),
    usedLocations: [],
    lastResult: null,
    finished: false,
    result: null,
  };
  startRound(g, ctx);
  return g;
}

function action(g, ctx, pid, msg) {
  if (!g.active.has(pid)) return;
  switch (msg.a) {
    case 'accuse': {
      if (g.phase !== 'play') return;
      const target = msg.target;
      if (!g.active.has(target) || target === pid) return;
      if (g.accused.has(pid)) return 'Bu turdaki suçlama hakkını kullandın.';
      g.accused.add(pid);
      const remaining = g.deadline - Date.now();
      g.vote = { by: pid, target, votes: new Map([[pid, true]]), remaining };
      setPhase(g, ctx, 'vote', VOTE_MS, () => closeVote(g, ctx));
      ctx.fx({ kind: 'accuse', by: pid, target, byName: g.names[pid], targetName: g.names[target] });
      if (eligibleVoters(g).every((id) => g.vote.votes.has(id))) closeVote(g, ctx);
      return;
    }
    case 'vote': {
      if (g.phase !== 'vote' || pid === g.vote.target || g.vote.votes.has(pid)) return;
      g.vote.votes.set(pid, !!msg.yes);
      if (!msg.yes || eligibleVoters(g).every((id) => g.vote.votes.has(id))) closeVote(g, ctx);
      return;
    }
    case 'guess': {
      if (pid !== g.spy || g.phase !== 'play') return;
      const loc = LOCATIONS.find((l) => l.name === msg.location);
      if (!loc) return;
      if (loc === g.location) endRound(g, ctx, 'spy', 'guess-right', { guess: loc.name });
      else endRound(g, ctx, 'town', 'guess-wrong', { guess: loc.name });
      return;
    }
    case 'final': {
      if (g.phase !== 'final') return;
      const target = msg.target;
      if (!g.active.has(target) || target === pid) return;
      g.finalVotes.set(pid, target);
      if ([...g.active].every((id) => g.finalVotes.has(id))) tallyFinal(g, ctx);
      return;
    }
    default:
  }
}

function onLeave(g, ctx, pid) {
  g.active.delete(pid);
  if (g.active.size < 3) return 'abort';
  g.finalVotes.delete(pid);
  if (['play', 'vote', 'final'].includes(g.phase)) {
    if (pid === g.spy) {
      endRound(g, ctx, 'town', 'spy-left');
    } else if (g.phase === 'vote') {
      if (pid === g.vote.target) {
        const remaining = g.vote.remaining;
        g.vote = null;
        startPlay(g, ctx, Math.max(MIN_RESUME_MS, remaining));
      } else if (eligibleVoters(g).every((id) => g.vote.votes.has(id))) {
        closeVote(g, ctx);
      }
    } else if (g.phase === 'final' && [...g.active].every((id) => g.finalVotes.has(id))) {
      tallyFinal(g, ctx);
    }
  }
  return 'continue';
}

function view(g, ctx, vid) {
  const me = g.active.has(vid) ? vid : null;
  const roundLabel = `Tur ${g.round}/${g.rounds}`;
  let status = '';
  let timer = null;
  switch (g.phase) {
    case 'play':
      status = `${roundLabel} · soruları sorun, casusu bulun! İlk soru: ${g.names[g.firstAsker]}`;
      timer = { label: 'Süre', start: g.phaseStart, deadline: g.deadline };
      break;
    case 'vote':
      status = `Oylama: ${g.names[g.vote.by]}, ${g.names[g.vote.target]} oyuncusunu casuslukla suçluyor`;
      timer = { label: 'Oylama', start: g.phaseStart, deadline: g.deadline };
      break;
    case 'final':
      status = `Süre doldu! Son oylama (${g.finalVotes.size}/${g.active.size})`;
      timer = { label: 'Son oylama', start: g.phaseStart, deadline: g.deadline };
      break;
    case 'roundEnd':
      status = g.lastResult.winner === 'spy' ? `${roundLabel} · casus kazandı` : `${roundLabel} · casus yakalandı`;
      timer = { label: 'Sonraki tur', start: g.phaseStart, deadline: g.deadline };
      break;
    default:
      status = 'Oyun bitti';
  }

  let card = null;
  if (me && ['play', 'vote', 'final'].includes(g.phase)) {
    card = me === g.spy ? { spy: true } : { spy: false, location: g.location.name, role: g.roles[me] };
  }

  return {
    phase: g.phase,
    phaseStart: g.phaseStart,
    deadline: g.deadline,
    round: g.round,
    rounds: g.rounds,
    locations: LOCATIONS.map((l) => l.name),
    card,
    firstAsker: g.firstAsker,
    players: g.ids.map((id) => ({
      id,
      name: g.names[id],
      active: g.active.has(id),
      score: g.scores[id],
      usedAccuse: g.accused.has(id),
      finalVoted: g.phase === 'final' && g.finalVotes.has(id),
    })),
    vote: g.vote && {
      by: g.vote.by,
      target: g.vote.target,
      yes: [...g.vote.votes.values()].filter(Boolean).length,
      eligible: eligibleVoters(g).length,
      myVote: me && g.vote.votes.has(me) ? g.vote.votes.get(me) : null,
    },
    myFinal: me ? g.finalVotes.get(me) ?? null : null,
    lastResult: ['roundEnd', 'over'].includes(g.phase) ? g.lastResult : null,
    status,
    timer,
    countdown: null,
    result: g.result,
  };
}

module.exports = {
  id: 'casus',
  name: 'Casus Kim?',
  tagline: 'Herkes mekânı biliyor, biri hariç. Sorularla casusu bul ya da casussan belli etmeden mekânı çöz.',
  players: [3, 10],
  minutes: '15–30 dk',
  howTo: [
    'Herkes aynı mekânı ve kendine düşen rolü görür. Biriniz casustur ve mekânı bilmez.',
    'Sırayla birbirinize mekânla ilgili sorular sorun (sesli ya da sohbetten). Casus belli olmasın diye çok açık soru sormayın!',
    'Birinden şüphelenirsen suçla: diğer herkes “evet” derse suçlanan açıklanır. Herkesin turda bir suçlama hakkı var.',
    'Casus istediği an mekânı tahmin edebilir. Bilirse kazanır, bilemezse kaybeder.',
    'Süre biterse son oylama yapılır. Puanlar: casus yakalanırsa herkese +1 (yakalatan +1 daha), casus kazanırsa +2, mekânı bilirse +3.',
  ],
  settingsSchema: [
    {
      key: 'minutes',
      type: 'choice',
      label: 'Tur süresi',
      default: 8,
      options: [
        { value: 5, label: '5 dk' },
        { value: 8, label: '8 dk' },
        { value: 10, label: '10 dk' },
      ],
    },
    {
      key: 'rounds',
      type: 'choice',
      label: 'Tur sayısı',
      default: 5,
      options: [3, 5, 7].map((v) => ({ value: v, label: `${v} tur` })),
    },
  ],
  LOCATIONS,
  create,
  action,
  view,
  onLeave,
};
