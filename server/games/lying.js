// Lying C*nt: everyone gets a plain yellow ball, one player gets the striped one.
// Each round one random player secretly peeks at another player's ball (and may lie about it).
// Discuss, vote someone out, their ball is revealed to everyone.
// Village wins when the striped ball is voted out. Striped wins by surviving to the final 2.

const MIN_PLAYERS = 3;
let io = null;
let broadcast = () => {};
function init(socketIo, bc) { io = socketIo; if (bc) broadcast = bc; }

// The Peek was removed at the group's request; peekOn is always false.
function defaultSettings() { return { peek: false, timer: 0 }; }
function sanitizeSettings(s) {
  s = s || {};
  const timer = parseInt(s.timer, 10);
  return { peek: false, timer: [0, 60, 120, 180, 300].includes(timer) ? timer : 0 };
}

const socketOf = (room, id) => { const p = room.players.find(x => x.id === id); return p && p.socketId; };
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function clearTimer(r) { if (r && r.timer) { clearTimeout(r.timer); r.timer = null; } }
const connected = (room, id) => room.players.some(p => p.id === id && p.connected !== false);

function start(room) {
  const s = sanitizeSettings(room.settings.lying);
  const ids = room.players.map(p => p.id);
  room.round = {
    game: 'lying',
    phase: 'discuss',
    names: Object.fromEntries(room.players.map(p => [p.id, p.name])),
    order: ids,
    alive: ids.slice(),
    striped: pick(ids),
    peekOn: s.peek,
    timerSecs: s.timer,
    roundNum: 0,
    peekQueue: [],
    peek: null,
    votes: {},
    last: null, // last elimination {id, striped}
    history: [],
    tieNote: false,
    winner: null,
    timer: null
  };
  room.phase = 'playing';
  newRound(room);
}

// Peekers rotate through everyone alive before anyone peeks twice.
function nextPeeker(r) {
  r.peekQueue = r.peekQueue.filter(id => r.alive.includes(id));
  if (!r.peekQueue.length) r.peekQueue = shuffle(r.alive);
  return r.peekQueue.shift();
}

function newRound(room) {
  const r = room.round;
  r.roundNum++;
  r.votes = {};
  r.tieNote = false;
  r.peek = null;
  if (r.peekOn && r.alive.length >= 3) {
    const peeker = nextPeeker(r);
    const target = pick(r.alive.filter(id => id !== peeker));
    r.peek = { peeker, target };
  }
  startDiscuss(room);
}

function startDiscuss(room) {
  const r = room.round;
  clearTimer(r);
  r.phase = 'discuss';
  r.votes = {};
  r.endsAt = r.timerSecs ? Date.now() + r.timerSecs * 1000 : null;
  if (r.timerSecs) {
    r.timer = setTimeout(() => {
      if (room.round === r && r.phase === 'discuss') { openVote(room); broadcast(room.code); }
    }, r.timerSecs * 1000 + 300);
  }
}

function openVote(room) {
  const r = room.round;
  if (!r || r.phase !== 'discuss') return;
  clearTimer(r);
  r.phase = 'vote';
  r.endsAt = null;
  r.votes = {};
}

function vote(room, id, target) {
  const r = room.round;
  if (!r || r.phase !== 'vote' || !r.alive.includes(id)) return;
  if (!r.alive.includes(target) || target === id) return;
  r.votes[id] = target;
  maybeResolve(room);
}

function maybeResolve(room, force) {
  const r = room.round;
  const voters = r.alive.filter(id => connected(room, id));
  if (!force && !voters.every(id => r.votes[id])) return;
  const tally = {};
  Object.values(r.votes).forEach(t => { if (r.alive.includes(t)) tally[t] = (tally[t] || 0) + 1; });
  const max = Math.max(0, ...Object.values(tally));
  const top = Object.keys(tally).filter(t => tally[t] === max);
  if (max === 0 || top.length !== 1) {
    // Tie: nobody goes, talk it out again (same peek info stands)
    r.lastTally = tally;
    startDiscuss(room);
    r.tieNote = true;
    return;
  }
  eliminate(room, top[0], tally);
}

function closeVote(room) { const r = room.round; if (r && r.phase === 'vote') maybeResolve(room, true); }

function eliminate(room, id, tally) {
  const r = room.round;
  clearTimer(r);
  r.alive = r.alive.filter(x => x !== id);
  const wasStriped = id === r.striped;
  r.last = { id, striped: wasStriped, tally: tally || null };
  r.history.push({ round: r.roundNum, id, striped: wasStriped });
  r.phase = 'reveal';
  r.revealAt = Date.now();
  if (wasStriped) r.winner = 'village';
  else if (r.alive.length <= 2) r.winner = 'striped';
}

function next(room) {
  const r = room.round;
  if (!r || r.phase !== 'reveal') return;
  if (r.winner) { r.phase = 'results'; return; }
  newRound(room);
}

function privateState(room, id) {
  const r = room.round;
  const you = { ball: id === r.striped ? 'striped' : 'plain', alive: r.alive.includes(id), roundNum: r.roundNum, peek: null };
  if (r.peek && r.peek.peeker === id && r.phase !== 'results') {
    you.peek = { target: r.peek.target, name: r.names[r.peek.target], ball: r.peek.target === r.striped ? 'striped' : 'plain' };
  }
  return you;
}
function resendPrivate(room, id) {
  const sid = socketOf(room, id);
  if (room.round && room.round.game === 'lying' && sid) io.to(sid).emit('lc_you', privateState(room, id));
}
function syncPrivate(room) { room.round.order.forEach(id => resendPrivate(room, id)); }

function onPlayerRemoved(room, id) {
  const r = room.round;
  if (!r || r.game !== 'lying') return;
  r.order = r.order.filter(x => x !== id);
  const wasAlive = r.alive.includes(id);
  r.alive = r.alive.filter(x => x !== id);
  delete r.votes[id];
  Object.keys(r.votes).forEach(v => { if (r.votes[v] === id) delete r.votes[v]; });
  if (r.phase === 'results') return;
  if (id === r.striped) { clearTimer(r); r.winner = 'village'; r.left = r.names[id]; r.phase = 'results'; return; }
  if (wasAlive && r.alive.length <= 2) { clearTimer(r); r.winner = 'striped'; r.phase = 'results'; return; }
  if (r.peek && (r.peek.peeker === id || r.peek.target === id)) r.peek = null;
  if (r.phase === 'vote') maybeResolve(room);
}

function cleanup(room) { clearTimer(room.round); }

function publicState(room) {
  const r = room.round;
  const out = {
    game: 'lying',
    phase: r.phase,
    roundNum: r.roundNum,
    players: r.order.map(id => ({ id, name: r.names[id], alive: r.alive.includes(id), voted: r.phase === 'vote' && !!r.votes[id] })),
    aliveCount: r.alive.length,
    peekHappened: !!r.peek,
    endsAt: r.endsAt || null,
    serverNow: Date.now(),
    tieNote: r.tieNote,
    history: r.history.map(h => ({ round: h.round, name: r.names[h.id], striped: h.striped }))
  };
  if (r.phase === 'reveal' || r.phase === 'results') {
    if (r.last) out.last = { id: r.last.id, name: r.names[r.last.id], striped: r.last.striped, tally: r.last.tally ? Object.entries(r.last.tally).map(([id, n]) => ({ name: r.names[id], n })).sort((a, b) => b.n - a.n) : null };
    out.winner = r.winner;
    out.revealAt = r.revealAt;
  }
  if (r.phase === 'results') {
    out.stripedName = r.names[r.striped] || r.left || '?';
    out.left = r.left || null;
  }
  return out;
}

module.exports = {
  init, defaultSettings, sanitizeSettings, start, openVote, vote, closeVote, next,
  resendPrivate, syncPrivate, onPlayerRemoved, publicState, cleanup, MIN_PLAYERS
};
