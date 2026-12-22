// Sketchy — everyone draws one stroke at a time on a shared picture of a secret word.
// One player (the Fake) only knows the category. After the laps, everyone votes for the Fake.
// Fake escapes (most votes on someone else, or a tie) = Fake wins.
// Fake caught = 15 seconds to pick the word from 8 options; right pick still wins.

const { CATEGORIES, COLORS } = require('../sketchy-content');

const MIN_PLAYERS = 4;
const MAX_PLAYERS = 10;
const GUESS_MS = 15 * 1000;
const MAX_PTS = 800;      // per stroke
const GUESS_OPTIONS = 8;

let io = null;
let broadcast = () => {};
function init(socketIo, bc) { io = socketIo; if (bc) broadcast = bc; }
function defaultSettings() { return { laps: 2 }; }
function sanitizeSettings(s) {
  s = s || {};
  const laps = parseInt(s.laps, 10);
  return { laps: laps >= 1 && laps <= 3 ? laps : 2 };
}
const socketOf = (room, id) => { const p = room.players.find(x => x.id === id); return p && p.socketId; };
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function clearTimer(r) { if (r && r.timer) { clearTimeout(r.timer); r.timer = null; } }

function pickWord(room) {
  const used = room.skUsed || (room.skUsed = []);
  const all = [];
  Object.entries(CATEGORIES).forEach(([cat, words]) => words.forEach(w => all.push([cat, w])));
  let pool = all.filter(([, w]) => !used.includes(w));
  if (!pool.length) { room.skUsed = []; pool = all; }
  const [cat, word] = pool[Math.floor(Math.random() * pool.length)];
  room.skUsed.push(word);
  return { cat, word };
}

function start(room) {
  const s = sanitizeSettings(room.settings.sketchy);
  const ids = room.players.map(p => p.id);
  const fake = ids[Math.floor(Math.random() * ids.length)];
  let order = shuffle(ids);
  // The Fake never draws first: a blank page gives them nothing to work with.
  if (order[0] === fake && order.length > 1) { const j = 1 + Math.floor(Math.random() * (order.length - 1)); [order[0], order[j]] = [order[j], order[0]]; }
  const { cat, word } = pickWord(room);
  room.round = {
    game: 'sketchy',
    phase: 'reveal',
    laps: s.laps,
    category: cat,
    word,
    fake,
    order,
    names: Object.fromEntries(room.players.map(p => [p.id, p.name])),
    colors: Object.fromEntries(order.map((id, i) => [id, COLORS[i % COLORS.length]])),
    turn: 0,               // index into the full turn list (order × laps)
    strokes: [],
    live: null,
    votes: {},
    guessOptions: null,
    guessEndsAt: null,
    result: null,
    timer: null
  };
  room.phase = 'playing';
}

const totalTurns = (r) => r.order.length * r.laps;
const drawerOf = (r) => r.order[r.turn % r.order.length];

function beginDrawing(room) {
  const r = room.round;
  if (r.phase !== 'reveal') return;
  r.phase = 'draw';
  r.turn = 0;
}

function cleanPts(pts) {
  if (!Array.isArray(pts)) return [];
  const out = [];
  for (const p of pts.slice(0, 200)) {
    if (!Array.isArray(p)) continue;
    const x = Math.round(Number(p[0])), y = Math.round(Number(p[1]));
    if (Number.isFinite(x) && Number.isFinite(y)) out.push([Math.max(0, Math.min(1000, x)), Math.max(0, Math.min(1000, y))]);
  }
  return out;
}

// Live points from the current drawer. Returns the cleaned points to relay, or null.
function addPoints(room, playerId, pts) {
  const r = room.round;
  if (!r || r.phase !== 'draw' || drawerOf(r) !== playerId) return null;
  const clean = cleanPts(pts);
  if (!clean.length) return null;
  if (!r.live || r.live.pid !== playerId) r.live = { pid: playerId, color: r.colors[playerId], pts: [] };
  const room_ = MAX_PTS - r.live.pts.length;
  if (room_ <= 0) return null;
  const add = clean.slice(0, room_);
  r.live.pts.push(...add);
  return { pid: playerId, color: r.live.color, pts: add };
}

function cancelStroke(room, playerId) {
  const r = room.round;
  if (!r || r.phase !== 'draw' || drawerOf(r) !== playerId) return false;
  r.live = null;
  return true;
}

function endStroke(room, playerId, pts) {
  const r = room.round;
  if (!r || r.phase !== 'draw' || drawerOf(r) !== playerId) return false;
  if (pts) addPoints(room, playerId, pts);
  if (!r.live || r.live.pid !== playerId || r.live.pts.length < 2) { r.live = null; return false; }
  r.strokes.push({ pid: playerId, color: r.live.color, pts: r.live.pts, lap: Math.floor(r.turn / r.order.length) + 1 });
  r.live = null;
  advanceTurn(room);
  return true;
}

function advanceTurn(room) {
  const r = room.round;
  r.turn++;
  if (r.turn >= totalTurns(r)) { r.phase = 'vote'; r.votes = {}; }
}

function vote(room, playerId, target) {
  const r = room.round;
  if (!r || r.phase !== 'vote') return;
  if (!r.order.includes(playerId) || !r.order.includes(target) || playerId === target) return;
  r.votes[playerId] = target;
  if (r.order.every(id => r.votes[id])) closeVote(room);
}

function tally(r) {
  const t = {};
  Object.values(r.votes).forEach(v => { if (r.order.includes(v)) t[v] = (t[v] || 0) + 1; });
  return t;
}

function closeVote(room) {
  const r = room.round;
  if (!r || r.phase !== 'vote') return;
  const t = tally(r);
  const max = Math.max(0, ...Object.values(t));
  const top = Object.keys(t).filter(id => t[id] === max);
  const base = { fake: r.fake, word: r.word, category: r.category, tally: t };
  if (!max || top.length > 1) {
    r.result = { ...base, winner: 'fake', reason: 'tie', voted: null };
    r.phase = 'results';
    return;
  }
  const voted = top[0];
  if (voted !== r.fake) {
    r.result = { ...base, winner: 'fake', reason: 'wrong', voted };
    r.phase = 'results';
    return;
  }
  // Caught. Last chance: pick the word.
  const others = shuffle(CATEGORIES[r.category].filter(w => w !== r.word)).slice(0, GUESS_OPTIONS - 1);
  r.guessOptions = shuffle([r.word, ...others]);
  r.guessEndsAt = Date.now() + GUESS_MS;
  r.phase = 'guess';
  r.caughtTally = t;
  clearTimer(r);
  r.timer = setTimeout(() => {
    if (room.round === r && r.phase === 'guess') {
      r.result = { ...base, winner: 'artists', reason: 'guess_timeout', voted, guess: null };
      r.phase = 'results';
      broadcast(room.code);
    }
  }, GUESS_MS + 500);
}

function guess(room, playerId, word) {
  const r = room.round;
  if (!r || r.phase !== 'guess' || playerId !== r.fake) return;
  if (!r.guessOptions.includes(word)) return;
  clearTimer(r);
  const right = word === r.word;
  r.result = { fake: r.fake, word: r.word, category: r.category, tally: r.caughtTally, voted: r.fake, guess: word, winner: right ? 'fake' : 'artists', reason: right ? 'guess_right' : 'guess_wrong' };
  r.phase = 'results';
}

function again(room) {
  const r = room.round;
  if (!r || r.phase !== 'results') return;
  clearTimer(r);
  start(room);
}

function privateState(room, id) {
  const r = room.round;
  const fake = id === r.fake;
  return { fake, category: r.category, word: fake ? null : r.word, color: r.colors[id] };
}
function resendPrivate(room, id) {
  const sid = socketOf(room, id);
  if (room.round && room.round.game === 'sketchy' && sid) io.to(sid).emit('sk_you', privateState(room, id));
}
function syncPrivate(room) { room.round.order.forEach(id => resendPrivate(room, id)); }

function onPlayerRemoved(room, id) {
  const r = room.round;
  if (!r || r.game !== 'sketchy') return;
  if (r.phase === 'results') return;
  if (id === r.fake) {
    clearTimer(r);
    r.result = { fake: r.fake, word: r.word, category: r.category, tally: tally(r), voted: null, winner: 'artists', reason: 'left' };
    r.phase = 'results';
    return;
  }
  // Keep the turn pointing at the same upcoming drawer.
  const lap = Math.floor(r.turn / r.order.length);
  const pos = r.turn % r.order.length;
  const idx = r.order.indexOf(id);
  const wasDrawing = r.phase === 'draw' && idx === pos;
  r.order = r.order.filter(x => x !== id);
  delete r.votes[id];
  Object.keys(r.votes).forEach(v => { if (r.votes[v] === id) delete r.votes[v]; });
  if (r.live && r.live.pid === id) r.live = null;
  if (r.order.length < 3) {
    clearTimer(r);
    r.result = { fake: r.fake, word: r.word, category: r.category, tally: tally(r), voted: null, winner: 'fake', reason: 'too_few' };
    r.phase = 'results';
    return;
  }
  if (r.phase === 'draw') {
    let newPos = idx < pos ? pos - 1 : pos;
    r.turn = lap * r.order.length + newPos;
    if (wasDrawing && newPos >= r.order.length) r.turn = (lap + 1) * r.order.length;
    if (r.turn >= totalTurns(r)) { r.phase = 'vote'; r.votes = {}; }
  }
  if (r.phase === 'vote' && r.order.every(x => r.votes[x])) closeVote(room);
}

function publicState(room) {
  const r = room.round;
  const showVotes = r.phase === 'results';
  return {
    game: 'sketchy',
    phase: r.phase,
    category: r.category,
    laps: r.laps,
    lap: Math.min(r.laps, Math.floor(r.turn / r.order.length) + 1),
    turn: r.turn,
    totalTurns: totalTurns(r),
    drawer: r.phase === 'draw' ? drawerOf(r) : null,
    players: r.order.map(id => ({ id, name: r.names[id], color: r.colors[id], voted: r.phase === 'vote' && !!r.votes[id], votedFor: showVotes ? (r.votes[id] || null) : undefined })),
    strokes: r.strokes,
    live: r.live,
    votedCount: Object.keys(r.votes).length,
    guessOptions: r.phase === 'guess' ? r.guessOptions : null,
    guessEndsAt: r.phase === 'guess' ? r.guessEndsAt : null,
    fakeName: (r.phase === 'guess' || r.phase === 'results') ? r.names[r.fake] : null,
    fakeId: (r.phase === 'guess' || r.phase === 'results') ? r.fake : null,
    serverNow: Date.now(),
    result: r.result ? { ...r.result, fakeName: r.names[r.result.fake], votedName: r.result.voted ? r.names[r.result.voted] : null } : null
  };
}

function cleanup(room) { clearTimer(room.round); }

module.exports = {
  init, defaultSettings, sanitizeSettings, start, beginDrawing, addPoints, cancelStroke, endStroke,
  vote, closeVote, guess, again, resendPrivate, syncPrivate, onPlayerRemoved, publicState, cleanup,
  MIN_PLAYERS, MAX_PLAYERS
};
