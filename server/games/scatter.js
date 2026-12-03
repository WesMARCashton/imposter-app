// Scattergories (with a debate twist).
// Each round: a letter + 10 categories, everyone types answers before the timer runs out.
// Review: one category at a time. Anyone can Challenge an answer; the table votes to keep or kill it.
// Scoring: unique valid answer 1, duplicate 0. A "Stretch" answer (max 2 per round) scores 2 if it
// survives, but costs 1 if the table votes it down.

const { LETTERS, CATEGORIES } = require('../scatter-content');

const MIN_PLAYERS = 2;
const NUM_CATS = 10;
const MAX_STRETCH = 2;
const MAX_LEN = 40;
const MAX_CHALLENGES = 3; // per player, per round

let io = null;
let broadcast = () => {};
function init(socketIo, bc) { io = socketIo; if (bc) broadcast = bc; }
function defaultSettings() { return { rounds: 3, time: 180 }; }
function sanitizeSettings(s) {
  s = s || {};
  const rounds = parseInt(s.rounds, 10);
  const time = parseInt(s.time, 10);
  return { rounds: rounds >= 1 && rounds <= 5 ? rounds : 3, time: time >= 30 && time <= 600 ? Math.round(time / 15) * 15 : 180 };
}
const socketOf = (room, id) => { const p = room.players.find(x => x.id === id); return p && p.socketId; };
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function clearTimer(r) { if (r && r.timer) { clearTimeout(r.timer); r.timer = null; } }

function norm(t) {
  return String(t || '').toLowerCase().replace(/^(the|a|an)\s+/, '').replace(/[^a-z0-9]/g, '');
}
function startsRight(text, letter) {
  const raw = String(text || '').trim().toLowerCase();
  if (!raw) return false;
  const l = letter.toLowerCase();
  const stripped = raw.replace(/^(the|a|an)\s+/, '');
  return raw[0] === l || stripped[0] === l;
}

function start(room) {
  const s = sanitizeSettings(room.settings.scatter);
  room.round = {
    game: 'scatter',
    phase: 'writing',
    totalRounds: s.rounds,
    time: s.time,
    roundNum: 0,
    names: Object.fromEntries(room.players.map(p => [p.id, p.name])),
    order: room.players.map(p => p.id),
    totals: Object.fromEntries(room.players.map(p => [p.id, 0])),
    usedLetters: [],
    usedCats: [],
    timer: null
  };
  room.phase = 'playing';
  newRound(room);
}

function newRound(room) {
  const r = room.round;
  clearTimer(r);
  r.roundNum++;
  const letterPool = LETTERS.filter(l => !r.usedLetters.includes(l));
  r.letter = shuffle(letterPool.length ? letterPool : LETTERS)[0];
  r.usedLetters.push(r.letter);
  let catPool = CATEGORIES.filter(c => !r.usedCats.includes(c));
  if (catPool.length < NUM_CATS) catPool = CATEGORIES.slice();
  r.cats = shuffle(catPool).slice(0, NUM_CATS);
  r.usedCats.push(...r.cats);
  r.answers = Object.fromEntries(r.order.map(id => [id, Array(NUM_CATS).fill('')]));
  r.stretch = Object.fromEntries(r.order.map(id => [id, []]));
  r.done = [];
  r.chLeft = Object.fromEntries(r.order.map(id => [id, MAX_CHALLENGES]));
  r.phase = 'writing';
  r.endsAt = Date.now() + r.time * 1000;
  r.review = null;
  r.roundScores = null;
  r.timer = setTimeout(() => {
    if (room.round === r && r.phase === 'writing') { beginReview(room); broadcast(room.code); }
  }, r.time * 1000 + 500);
}

// ---- Writing ----
function setAnswer(room, id, idx, text) {
  const r = room.round;
  if (!r || r.phase !== 'writing' || !r.answers[id]) return;
  idx = parseInt(idx, 10);
  if (!(idx >= 0 && idx < NUM_CATS)) return;
  r.answers[id][idx] = String(text || '').replace(/\s+/g, ' ').slice(0, MAX_LEN);
}
function setAll(room, id, answers) {
  const r = room.round;
  if (!r || r.phase !== 'writing' || !r.answers[id] || !Array.isArray(answers)) return;
  for (let i = 0; i < NUM_CATS; i++) if (typeof answers[i] === 'string') setAnswer(room, id, i, answers[i]);
}
function toggleStretch(room, id, idx) {
  const r = room.round;
  if (!r || r.phase !== 'writing' || !r.stretch[id]) return { error: 'Not now' };
  idx = parseInt(idx, 10);
  if (!(idx >= 0 && idx < NUM_CATS)) return { error: 'Bad answer' };
  const list = r.stretch[id];
  if (list.includes(idx)) { r.stretch[id] = list.filter(i => i !== idx); return { ok: true }; }
  if (list.length >= MAX_STRETCH) return { error: `Only ${MAX_STRETCH} Stretches per round` };
  list.push(idx);
  return { ok: true };
}
function markDone(room, id, done) {
  const r = room.round;
  if (!r || r.phase !== 'writing' || !r.answers[id]) return;
  r.done = r.done.filter(x => x !== id);
  if (done !== false) r.done.push(id);
  const active = r.order.filter(pid => room.players.some(p => p.id === pid && p.connected !== false));
  if (active.length && active.every(pid => r.done.includes(pid))) beginReview(room);
}
function endWriting(room) {
  const r = room.round;
  if (r && r.phase === 'writing') beginReview(room);
}

// ---- Review ----
function beginReview(room) {
  const r = room.round;
  clearTimer(r);
  r.phase = 'review';
  r.endsAt = null;
  // Build entries for every category
  r.review = {
    ci: 0,
    challenge: null,
    entries: r.cats.map((cat, ci) => {
      const list = r.order.filter(id => r.answers[id]).map(id => {
        const text = r.answers[id][ci].trim();
        return { id, text, stretch: r.stretch[id].includes(ci) && !!text, valid: startsRight(text, r.letter), dup: false, status: null };
      });
      const counts = {};
      list.forEach(e => { if (e.valid) { const k = norm(e.text); counts[k] = (counts[k] || 0) + 1; } });
      list.forEach(e => { if (e.valid && counts[norm(e.text)] > 1) e.dup = true; });
      return list;
    })
  };
}

function entryOf(r, ci, authorId) { return r.review && r.review.entries[ci] && r.review.entries[ci].find(e => e.id === authorId); }

function challenge(room, id, authorId) {
  const r = room.round;
  if (!r || r.phase !== 'review' || r.review.challenge || id === authorId) return;
  if (!r.answers[id]) return;
  const e = entryOf(r, r.review.ci, authorId);
  if (!e || !e.valid || e.status) return;
  if (!(r.chLeft[id] > 0)) return;
  r.chLeft[id]--;
  r.review.challenge = { authorId, by: id, votes: {} };
  r.review.challenge.votes[id] = 'reject';
  maybeResolve(room);
}

function voters(room, r) {
  const c = r.review.challenge;
  return r.order.filter(pid => pid !== c.authorId && room.players.some(p => p.id === pid && p.connected !== false));
}

function vote(room, id, v) {
  const r = room.round;
  if (!r || r.phase !== 'review' || !r.review.challenge) return;
  const c = r.review.challenge;
  if (id === c.authorId || !r.answers[id] || !['keep', 'reject'].includes(v)) return;
  c.votes[id] = v;
  maybeResolve(room);
}

function maybeResolve(room, force) {
  const r = room.round;
  const c = r.review.challenge;
  if (!c) return;
  const vs = voters(room, r);
  if (!force && !vs.every(pid => c.votes[pid])) return;
  const vals = Object.values(c.votes);
  const rejects = vals.filter(v => v === 'reject').length;
  const keeps = vals.length - rejects;
  const e = entryOf(r, r.review.ci, c.authorId);
  if (e) {
    e.status = rejects > keeps ? 'rejected' : 'upheld'; // tie = benefit of the doubt
    e.tally = { keep: keeps, reject: rejects };
    e.challengedBy = c.by;
  }
  r.review.challenge = null;
}
function closeVote(room) { const r = room.round; if (r && r.phase === 'review' && r.review.challenge) maybeResolve(room, true); }

function nextCategory(room) {
  const r = room.round;
  if (!r || r.phase !== 'review' || r.review.challenge) return;
  if (r.review.ci < NUM_CATS - 1) { r.review.ci++; return; }
  scoreRound(r);
  r.phase = 'roundEnd';
}
function prevCategory(room) {
  const r = room.round;
  if (!r || r.phase !== 'review' || r.review.challenge || r.review.ci === 0) return;
  r.review.ci--;
}

function points(e) {
  if (!e.text || !e.valid) return 0;
  if (e.status === 'rejected') return e.stretch ? -1 : 0;
  if (e.dup) return 0;
  return e.stretch ? 2 : 1;
}

function scoreRound(r) {
  const scores = Object.fromEntries(r.order.map(id => [id, 0]));
  r.review.entries.forEach(list => list.forEach(e => { if (scores[e.id] !== undefined) scores[e.id] += points(e); }));
  r.roundScores = scores;
  Object.keys(scores).forEach(id => { r.totals[id] = (r.totals[id] || 0) + scores[id]; });
}

function nextRound(room) {
  const r = room.round;
  if (!r || r.phase !== 'roundEnd') return;
  if (r.roundNum >= r.totalRounds) { r.phase = 'results'; return; }
  newRound(room);
}

// ---- Plumbing ----
function privateState(room, id) {
  const r = room.round;
  return { roundNum: r.roundNum, answers: (r.answers && r.answers[id]) || [], stretch: (r.stretch && r.stretch[id]) || [] };
}
function resendPrivate(room, id) {
  const sid = socketOf(room, id);
  if (room.round && room.round.game === 'scatter' && sid) io.to(sid).emit('sc_you', privateState(room, id));
}

function onPlayerRemoved(room, id) {
  const r = room.round;
  if (!r || r.game !== 'scatter') return;
  r.order = r.order.filter(x => x !== id);
  if (r.answers) delete r.answers[id];
  if (r.stretch) delete r.stretch[id];
  r.done = (r.done || []).filter(x => x !== id);
  if (r.review) {
    r.review.entries = r.review.entries.map(list => list.filter(e => e.id !== id));
    const c = r.review.challenge;
    if (c) {
      if (c.authorId === id) r.review.challenge = null;
      else { delete c.votes[id]; maybeResolve(room); }
    }
  }
  if (r.phase === 'writing') {
    const active = r.order.filter(pid => room.players.some(p => p.id === pid && p.connected !== false));
    if (active.length && active.every(pid => r.done.includes(pid))) beginReview(room);
  }
}

function cleanup(room) { clearTimer(room.round); }

function board(r) {
  return r.order.map(id => ({ id, name: r.names[id], total: r.totals[id] || 0, round: r.roundScores ? r.roundScores[id] : null }))
    .sort((a, b) => b.total - a.total);
}

function publicState(room) {
  const r = room.round;
  const out = {
    game: 'scatter',
    phase: r.phase,
    roundNum: r.roundNum,
    totalRounds: r.totalRounds,
    letter: r.letter,
    cats: r.cats,
    maxStretch: MAX_STRETCH,
    maxChallenges: MAX_CHALLENGES,
    chLeft: r.chLeft || {},
    endsAt: r.endsAt,
    serverNow: Date.now(),
    players: r.order.map(id => ({ id, name: r.names[id], done: (r.done || []).includes(id) })),
    board: board(r)
  };
  if (r.phase === 'review') {
    const ci = r.review.ci;
    const c = r.review.challenge;
    out.review = {
      ci,
      cat: r.cats[ci],
      entries: r.review.entries[ci].map(e => ({
        id: e.id, name: r.names[e.id], text: e.text, stretch: e.stretch, valid: e.valid, dup: e.dup,
        status: e.status, tally: e.tally || null, challengedBy: e.challengedBy ? r.names[e.challengedBy] : null, pts: points(e)
      })),
      challenge: c ? {
        authorId: c.authorId, authorName: r.names[c.authorId], byName: r.names[c.by],
        voted: Object.keys(c.votes), needed: voters(room, r).length,
        keep: Object.values(c.votes).filter(v => v === 'keep').length,
        reject: Object.values(c.votes).filter(v => v === 'reject').length
      } : null
    };
  }
  if (r.phase === 'roundEnd' || r.phase === 'results') {
    // Full round recap
    out.recap = r.cats.map((cat, ci) => ({ cat, entries: r.review.entries[ci].map(e => ({ name: r.names[e.id], text: e.text, pts: points(e), stretch: e.stretch, status: e.status, dup: e.dup, valid: e.valid })) }));
  }
  return out;
}

module.exports = {
  init, defaultSettings, sanitizeSettings, start, setAnswer, setAll, toggleStretch, markDone, endWriting,
  challenge, vote, closeVote, nextCategory, prevCategory, nextRound,
  resendPrivate, onPlayerRemoved, publicState, cleanup, MIN_PLAYERS,
  _test: { norm, startsRight, points }
};
