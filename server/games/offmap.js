// Off the Map — everyone shares a secret location and gets a job there, except the Weasel.
// Players question each other. Vote out the Weasel before they figure out where you are.

const { shuffle } = require('../util');
const { LOCATIONS } = require('../offmap-content');

const MIN_PLAYERS = 3;
const TIMER_OPTIONS = [0, 5, 8, 10, 15];
const BOARD_SIZE = 20; // locations shown each round (always includes the real one)
const CAUGHT_GUESS_MS = 15000; // a caught Weasel gets 15 seconds to name the location
const CHAOS_WAIT_MS = 2 * 60 * 1000;
let io = null;
let broadcast = () => {};

function init(socketIo, broadcastFn) { io = socketIo; broadcast = broadcastFn; }
// No round timer: the host calls the vote or a majority asks for one.
function defaultSettings() { return { chaos: false, chaosDelay: 10, chaosWait: true }; }
function sanitizeSettings(s) {
  s = s || {};
  const d = parseInt(s.chaosDelay, 10);
  // chaosDelay 0 = random 3-20s, rolled fresh each time chaos is triggered
  // chaosWait: the chaos button stays locked for the first 2 minutes of questions
  return { chaos: !!s.chaos, chaosDelay: d === 0 || (d >= 3 && d <= 20) ? d : 10, chaosWait: s.chaosWait !== false };
}
// Chaos lands chaosDelay seconds after the tap (host sets 3-20s); a vote opening in that window cancels it.
const socketOf = (room, id) => { const p = room.players.find(x => x.id === id); return p && p.socketId; };

// Weighted random pick: each time you were the Weasel in the last 4 games cuts your odds by 60%.
// Nobody is ever ruled out, so being picked recently doesn't clear you.
function pickSpy(room, ids) {
  const recent = room.offmapRecentSpies || [];
  const weights = ids.map(id => Math.pow(0.4, recent.filter(x => x === id).length));
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = Math.random() * total;
  for (let i = 0; i < ids.length; i++) {
    roll -= weights[i];
    if (roll < 0) return ids[i];
  }
  return ids[ids.length - 1];
}

// First asker rotates: everyone goes first once (random order) before anyone repeats,
// and nobody goes first twice in a row across cycles. Handles players joining/leaving.
function nextAsker(room, ids) {
  let q = (room.offmapAskerQueue || []).filter(id => ids.includes(id));
  if (!q.length) {
    q = shuffle(ids);
    if (q.length > 1 && q[0] === room.offmapLastAsker) q.push(q.shift());
  }
  const id = q.shift();
  // New players who joined mid-cycle get added to the end of this cycle
  ids.forEach(x => { if (!q.includes(x) && x !== id && !(room.offmapAskedThisCycle || []).includes(x)) q.push(x); });
  room.offmapAskedThisCycle = q.length ? [...(room.offmapAskedThisCycle || []).filter(x => ids.includes(x)), id] : [];
  room.offmapAskerQueue = q;
  room.offmapLastAsker = id;
  return id;
}

// New location, board and jobs for everyone except the Weasel.
function deal(room, ids, spyId) {
  const pool = LOCATIONS.filter(l => l.name !== room.lastOffmapLocation);
  const loc = pool[Math.floor(Math.random() * pool.length)];
  room.lastOffmapLocation = loc.name;
  const decoys = shuffle(LOCATIONS.filter(l => l.name !== loc.name)).slice(0, BOARD_SIZE - 1);
  const board = shuffle([loc, ...decoys]).map(l => l.name).sort((a, b) => a.localeCompare(b));
  const jobs = {};
  let deck = shuffle(loc.jobs);
  ids.filter(id => id !== spyId).forEach(id => {
    if (!deck.length) deck = shuffle(loc.jobs);
    jobs[id] = deck.shift();
  });
  return { location: loc.name, board, jobs };
}

function start(room) {
  const ids = room.players.map(p => p.id);
  const spyId = pickSpy(room, ids);
  room.offmapRecentSpies = [...(room.offmapRecentSpies || []), spyId].slice(-4);
  const d = deal(room, ids, spyId);

  const s = sanitizeSettings(room.settings.offmap);
  room.round = {
    game: 'offmap',
    phase: 'reveal',
    spyId,
    location: d.location,
    board: d.board,
    pausedRemaining: null,
    jobs: d.jobs,
    names: Object.fromEntries(room.players.map(p => [p.id, p.name])),
    firstAskerId: nextAsker(room, ids),
    minutes: 0,
    chaosOn: s.chaos,
    chaosDelay: s.chaosDelay,
    chaosWait: s.chaosWait,
    chaosUnlockAt: null, // set when questions start
    chaosCauser: null,
    noEarlyGuess: null,  // chaos penalty: causer who stays the Weasel can't use the early guess
    chaosUsed: false,   // tapped (private until it fires)
    chaosFired: false,  // public
    chaosAt: null,
    chaosTimer: null,
    endsAt: null,
    timer: null,
    votes: {},
    accusedId: null,
    result: null
  };
  room.phase = 'playing';
  room.players.forEach(p => sendRole(room, p.id));
}

function sendRole(room, id) {
  const r = room.round;
  const sid = socketOf(room, id);
  if (!sid) return;
  const spy = id === r.spyId;
  io.to(sid).emit('your_role', { game: 'offmap', spy, location: spy ? null : r.location, job: spy ? null : r.jobs[id], canChaos: spy && r.chaosOn && !r.chaosUsed, chaosDelay: r.chaosDelay, chaosUnlockAt: r.chaosUnlockAt, chaosAt: r.chaosAt, noEarlyGuess: spy && r.noEarlyGuess === id, serverNow: Date.now() });
}

function resendPrivate(room, id) { if (room.round) sendRole(room, id); }
function cleanup(room) { const r = room.round; if (!r) return; clearTimer(r); if (r.chaosTimer) { clearTimeout(r.chaosTimer); r.chaosTimer = null; } }

function clearTimer(r) { if (r.timer) { clearTimeout(r.timer); r.timer = null; } }

function startTimer(room, ms) {
  const r = room.round;
  clearTimer(r);
  r.endsAt = Date.now() + ms;
  r.timer = setTimeout(() => {
    if (room.round === r && r.phase === 'play') { r.phase = 'vote'; r.timer = null; r.pausedRemaining = 0; broadcast(room.code); }
  }, ms);
}

// Chaos: the Weasel can re-deal the whole round once. It lands 5s later for everyone.
function causeChaos(room, playerId) {
  const r = room.round;
  if (!r || !r.chaosOn || r.chaosUsed || r.phase !== 'play' || playerId !== r.spyId) return;
  if (r.chaosUnlockAt && Date.now() < r.chaosUnlockAt) return;
  r.chaosUsed = true;
  r.chaosCauser = playerId;
  sendRole(room, playerId); // hides the button on their phone right away
  r.chaosTimer = setTimeout(() => {
    r.chaosTimer = null;
    if (room.round !== r || r.phase !== 'play') return;
    fireChaos(room);
    broadcast(room.code);
  }, r.chaosDelay === 0 ? Math.round(3000 + Math.random() * 17000) : (r.chaosDelay || 10) * 1000);
}

function fireChaos(room) {
  const r = room.round;
  const ids = room.players.map(p => p.id);
  const old = r.spyId;
  // Fully random re-pick across everyone (the old Weasel has the same 1-in-N chance as anyone)
  const spyId = ids[Math.floor(Math.random() * ids.length)];
  const d = deal(room, ids, spyId);
  Object.assign(r, { spyId, location: d.location, board: d.board, jobs: d.jobs });
  // Fairness history tracks who ended up as the Weasel
  const hist = room.offmapRecentSpies || [];
  if (hist.length) hist[hist.length - 1] = spyId;
  r.votes = {};
  r.voteRequests = [];
  r.phase = 'play';
  r.chaosFired = true;
  r.chaosAt = Date.now();
  // Penalty: if the one who caused chaos is still the Weasel, no early guess for them this round
  if (spyId === r.chaosCauser) r.noEarlyGuess = spyId;
  room.players.forEach(p => sendRole(room, p.id));
}

function openVote(room) {
  const r = room.round;
  // The vote beat the chaos: cancel it. It still counts as used.
  if (r.chaosTimer) { clearTimeout(r.chaosTimer); r.chaosTimer = null; r.chaosBlocked = true; }
  r.pausedRemaining = r.endsAt ? Math.max(0, r.endsAt - Date.now()) : null;
  clearTimer(r);
  r.voteRequests = [];
  r.phase = 'vote';
}

// Anyone can quietly ask for a vote. When a majority of players (host included) ask, voting opens.
const votesNeeded = (room) => Math.floor(room.players.length / 2) + 1;
function requestVote(room, playerId, on) {
  const r = room.round;
  if (!r || r.phase !== 'play' || !room.players.some(p => p.id === playerId)) return;
  r.voteRequests = (r.voteRequests || []).filter(id => id !== playerId);
  if (on) r.voteRequests.push(playerId);
  if (r.voteRequests.length >= votesNeeded(room)) openVote(room);
}

// Host undo: back out of the vote and resume questions with whatever time was left.
function cancelVote(room) {
  const r = room.round;
  if (!r || r.phase !== 'vote') return;
  r.votes = {};
  r.voteRequests = [];
  r.phase = 'play';
  if (r.minutes && r.pausedRemaining > 0) startTimer(room, r.pausedRemaining);
  else r.endsAt = null;
  r.pausedRemaining = null;
}

function advance(room) {
  const r = room.round;
  if (!r) return;
  if (r.phase === 'reveal') {
    r.phase = 'play';
    r.chaosUnlockAt = r.chaosOn && r.chaosWait ? Date.now() + CHAOS_WAIT_MS : null;
    if (r.chaosOn) sendRole(room, r.spyId);
    if (r.minutes) startTimer(room, r.minutes * 60 * 1000);
  } else if (r.phase === 'play') {
    openVote(room);
  } else if (r.phase === 'vote') {
    tally(room);
  }
}

function vote(room, playerId, targetId) {
  const r = room.round;
  if (!r || r.phase !== 'vote') return;
  if (!room.players.some(p => p.id === playerId) || !room.players.some(p => p.id === targetId) || playerId === targetId) return;
  r.votes[playerId] = targetId;
  if (room.players.every(p => r.votes[p.id])) tally(room);
}

function tally(room) {
  const r = room.round;
  const counts = {};
  Object.values(r.votes).forEach(t => { counts[t] = (counts[t] || 0) + 1; });
  let max = 0, top = [];
  for (const id in counts) {
    if (counts[id] > max) { max = counts[id]; top = [id]; } else if (counts[id] === max) top.push(id);
  }
  r.voteCounts = counts;
  if (top.length !== 1) return finish(room, 'spy', 'tie');
  r.accusedId = top[0];
  if (top[0] !== r.spyId) return finish(room, 'spy', 'wrong_vote');
  r.phase = 'spy_guess';
  clearTimer(r);
  r.endsAt = Date.now() + CAUGHT_GUESS_MS;
  r.timer = setTimeout(() => {
    if (room.round === r && r.phase === 'spy_guess') { finish(room, 'crew', 'guess_timeout'); broadcast(room.code); }
  }, CAUGHT_GUESS_MS + 300);
}

function spyGuess(room, playerId, location) {
  const r = room.round;
  if (!r || playerId !== r.spyId || !['play', 'spy_guess'].includes(r.phase)) return;
  if (r.phase === 'play' && r.noEarlyGuess === playerId) return; // chaos penalty
  if (!r.board.includes(location)) return;
  r.spyGuess = location;
  const correct = location === r.location;
  if (r.phase === 'play') finish(room, correct ? 'spy' : 'crew', correct ? 'spy_called_it' : 'spy_guessed_wrong');
  else finish(room, correct ? 'spy' : 'crew', correct ? 'caught_but_guessed' : 'caught');
}

function finish(room, winner, reason) {
  const r = room.round;
  clearTimer(r);
  if (r.chaosTimer) { clearTimeout(r.chaosTimer); r.chaosTimer = null; }
  r.result = { winner, reason };
  r.phase = 'results';
}

function onPlayerRemoved(room, id) {
  const r = room.round;
  if (!r || r.game !== 'offmap' || r.phase === 'results') return;
  if (id === r.spyId) return finish(room, 'crew', 'spy_left');
  delete r.votes[id];
  r.voteRequests = (r.voteRequests || []).filter(x => x !== id);
  if (r.phase === 'play' && r.voteRequests.length && r.voteRequests.length >= votesNeeded(room)) openVote(room);
  Object.keys(r.votes).forEach(v => { if (r.votes[v] === id) delete r.votes[v]; });
  if (room.players.length < 2) return finish(room, 'spy', 'no_crew');
  if (r.phase === 'vote' && room.players.every(p => r.votes[p.id])) tally(room);
}

function publicState(room) {
  const r = room.round;
  const s = {
    game: 'offmap',
    phase: r.phase,
    locations: r.board,
    firstAskerId: r.firstAskerId,
    firstAskerName: r.names[r.firstAskerId],
    minutes: r.minutes,
    endsAt: r.endsAt,
    serverNow: Date.now(),
    votedIds: r.phase === 'vote' ? Object.keys(r.votes) : [],
    voteRequestCount: r.phase === 'play' ? (r.voteRequests || []).length : 0,
    voteRequestNeeded: votesNeeded(room),
    chaosOn: !!r.chaosOn,
    chaosFired: !!r.chaosFired,
    chaosAt: r.chaosAt || null,
    accusedId: r.phase === 'spy_guess' ? r.accusedId : null,
    accusedName: r.phase === 'spy_guess' ? r.names[r.accusedId] : null,
    result: null
  };
  if (r.phase === 'results') {
    s.result = {
      ...r.result,
      spyId: r.spyId,
      spyName: r.names[r.spyId],
      location: r.location,
      spyGuess: r.spyGuess || null,
      chaos: !!r.chaosFired,
      chaosBlocked: !!r.chaosBlocked,
      accusedName: r.accusedId ? r.names[r.accusedId] : null,
      roles: Object.keys(r.names).map(id => ({ id, name: r.names[id], job: id === r.spyId ? 'WEASEL' : r.jobs[id], votes: (r.voteCounts || {})[id] || 0 }))
    };
  }
  return s;
}

module.exports = {
  init, defaultSettings, sanitizeSettings, start, advance, cancelVote, requestVote, vote, spyGuess, causeChaos,
  resendPrivate, onPlayerRemoved, publicState, cleanup, MIN_PLAYERS, TIMER_OPTIONS, _test: { fireChaos }
};
