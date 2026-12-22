// The Weasel — Weasel Pack mode (internally "mole"): 1-3 Weasels who know they're Weasels.
// The crew share the real location; the Weasels all share one different, similar location (same category).
// Each vote, everyone still in picks (a) who's a Weasel and (b) what the Weasels' location is.
// The most-voted player is eliminated (Weasel or not) and revealed. Game ends when no Weasels are left.
// Scoring, everyone for themselves:
//   crew: +1 per round they voted for an actual Weasel, +3 if their last guess at the Weasels' location is right
//   Weasels: +1 per vote round survived, +2 for the last Weasel standing
const { shuffle } = require('../util');
const { LOCATIONS } = require('../offmap-content');

const BOARD_SIZE = 20;
const VOTE_LOCK_MS = 90 * 1000;
const PTS = { rightSuspect: 1, rightLocation: 3, moleSurvive: 1, lastMole: 2 };

let io = null;
let broadcast = () => {};
function init(socketIo, bc) { io = socketIo; if (bc) broadcast = bc; }

const socketOf = (room, id) => { const p = room.players.find(x => x.id === id); return p && p.socketId; };
const connected = (room, id) => room.players.some(p => p.id === id && p.connected !== false);
const maxMoles = (n) => Math.max(1, Math.floor((n - 1) / 2));

function start(room, s, firstAskerId) {
  const ids = room.players.map(p => p.id);
  const count = Math.min(Math.max(1, s.moles || 1), maxMoles(ids.length));
  const moles = shuffle(ids).slice(0, count);
  const pool = LOCATIONS.filter(l => l.name !== room.lastOffmapLocation);
  const loc = pool[Math.floor(Math.random() * pool.length)];
  room.lastOffmapLocation = loc.name;
  // The Weasels' location: similar (same category) but different
  const same = LOCATIONS.filter(l => l.cat === loc.cat && l !== loc);
  const from = same.length ? same : LOCATIONS.filter(l => l !== loc);
  const wloc = from[Math.floor(Math.random() * from.length)];
  const others = shuffle(LOCATIONS.filter(l => l !== loc && l !== wloc)).slice(0, BOARD_SIZE - 2);
  const board = shuffle([loc, wloc, ...others]).map(l => l.name).sort((a, b) => a.localeCompare(b));
  const crewDeck = shuffle(loc.jobs), wDeck = shuffle(wloc.jobs);
  const jobs = {};
  let ci = 0, wi = 0;
  ids.forEach(id => { jobs[id] = moles.includes(id) ? wDeck[wi++ % wDeck.length] : crewDeck[ci++ % crewDeck.length]; });
  room.round = {
    game: 'offmap',
    mode: 'mole',
    phase: 'reveal',
    location: loc.name,        // crew's location
    weaselLocation: wloc.name, // what everyone is trying to guess
    board,
    moles,
    jobs,
    alive: ids.slice(),
    names: Object.fromEntries(room.players.map(p => [p.id, p.name])),
    firstAskerId,
    roundNum: 1,
    voteUnlockAt: null,
    voteRequests: [],
    votes: {},          // id -> { suspect, loc }
    lastGuess: {},      // id -> location (non-moles)
    points: Object.fromEntries(ids.map(id => [id, 0])),
    rightVotes: Object.fromEntries(ids.map(id => [id, 0])),
    history: [],
    last: null,
    tieNote: false,
    result: null
  };
  room.phase = 'playing';
  room.players.forEach(p => sendRole(room, p.id));
}

function sendRole(room, id) {
  const r = room.round; const sid = socketOf(room, id);
  if (!r || !sid) return;
  const mole = r.moles.includes(id);
  io.to(sid).emit('your_role', {
    game: 'offmap', mode: 'mole', mole, spy: false,
    location: mole ? r.weaselLocation : r.location, job: r.jobs[id],
    alive: r.alive.includes(id), moleCount: r.moles.length
  });
}

const molesLeft = (r) => r.moles.filter(id => r.alive.includes(id));
// Weasels take over once they're at least half the players left (1 Weasel vs 1 crew can't be outvoted)
const weaselsWin = (r) => molesLeft(r).length > 0 && molesLeft(r).length * 2 >= r.alive.length;
const votersNeeded = (room) => { const r = room.round; return Math.floor(r.alive.length / 2) + 1; };
const voteLocked = (r) => !!(r.voteUnlockAt && Date.now() < r.voteUnlockAt);

function startQuestions(room) {
  const r = room.round;
  r.phase = 'play';
  r.voteUnlockAt = Date.now() + VOTE_LOCK_MS;
  r.voteRequests = [];
  r.votes = {};
}

function openVote(room) {
  const r = room.round;
  if (r.phase !== 'play' || voteLocked(r)) return;
  r.phase = 'mole_vote';
  r.votes = {};
  r.voteRequests = [];
  r.tieNote = false;
}

function requestVote(room, id, on) {
  const r = room.round;
  if (r.phase !== 'play' || !r.alive.includes(id) || voteLocked(r)) return;
  r.voteRequests = r.voteRequests.filter(x => x !== id && r.alive.includes(x));
  if (on) r.voteRequests.push(id);
  if (r.voteRequests.length >= votersNeeded(room)) openVote(room);
}

function castVote(room, id, suspect, loc) {
  const r = room.round;
  if (!r || r.phase !== 'mole_vote' || !r.alive.includes(id)) return;
  if (!r.alive.includes(suspect) || suspect === id || !r.board.includes(loc)) return;
  r.votes[id] = { suspect, loc };
  if (r.alive.filter(x => connected(room, x)).every(x => r.votes[x])) resolve(room);
}

function resolve(room) {
  const r = room.round;
  if (r.phase !== 'mole_vote') return;
  const tally = {};
  Object.entries(r.votes).forEach(([voter, v]) => {
    if (!r.alive.includes(v.suspect)) return;
    tally[v.suspect] = (tally[v.suspect] || 0) + 1;
    if (!r.moles.includes(voter)) {
      r.lastGuess[voter] = v.loc;
      if (r.moles.includes(v.suspect)) { r.points[voter] += PTS.rightSuspect; r.rightVotes[voter]++; }
    }
  });
  const max = Math.max(0, ...Object.values(tally));
  const top = Object.keys(tally).filter(t => tally[t] === max);
  if (!max || top.length !== 1) {
    // Tie: nobody out, back to questions (no new lock)
    r.phase = 'play'; r.votes = {}; r.voteRequests = []; r.tieNote = true; r.voteUnlockAt = null;
    return;
  }
  const out = top[0];
  r.alive = r.alive.filter(x => x !== out);
  const wasMole = r.moles.includes(out);
  // Moles still in after this vote survived the round
  molesLeft(r).forEach(m => { r.points[m] += PTS.moleSurvive; });
  if (wasMole && molesLeft(r).length === 0) r.points[out] += PTS.lastMole;
  r.last = { id: out, mole: wasMole, tally: Object.entries(tally).map(([id, n]) => ({ name: r.names[id], n })).sort((a, b) => b.n - a.n) };
  r.history.push({ round: r.roundNum, id: out, mole: wasMole });
  r.phase = 'mole_reveal';
  r.revealAt = Date.now();
  sendRole(room, out);
}

function finish(room, reason) {
  const r = room.round;
  Object.keys(r.lastGuess).forEach(id => { if (r.lastGuess[id] === r.weaselLocation) r.points[id] += PTS.rightLocation; });
  r.result = { reason };
  r.phase = 'results';
}

function next(room) {
  const r = room.round;
  if (r.phase !== 'mole_reveal') return;
  if (!molesLeft(r).length) return finish(room, 'all_caught');
  if (weaselsWin(r) || r.alive.length < 2) return finish(room, 'moles_took_over');
  r.roundNum++;
  r.tieNote = false;
  startQuestions(room);
}

// Host button: reveal -> questions, questions -> vote, vote -> close it, reveal -> next round
function advance(room) {
  const r = room.round;
  if (r.phase === 'reveal') startQuestions(room);
  else if (r.phase === 'play') openVote(room);
  else if (r.phase === 'mole_vote') resolve(room);
  else if (r.phase === 'mole_reveal') next(room);
}

function onPlayerRemoved(room, id) {
  const r = room.round;
  if (!r || r.phase === 'results') return;
  r.alive = r.alive.filter(x => x !== id);
  r.moles = r.moles.filter(x => x !== id);
  delete r.votes[id];
  r.voteRequests = r.voteRequests.filter(x => x !== id);
  if (!r.moles.length || !molesLeft(r).length) { finish(room, 'all_caught'); return; }
  if (r.phase !== 'mole_reveal' && weaselsWin(r)) { finish(room, 'moles_took_over'); return; }
  if (r.phase === 'mole_vote' && r.alive.filter(x => connected(room, x)).every(x => r.votes[x])) resolve(room);
}

function scores(r) {
  return Object.keys(r.points).filter(id => r.names[id]).map(id => ({ id, name: r.names[id], pts: r.points[id], mole: r.moles.includes(id), right: r.rightVotes[id] || 0, guess: r.lastGuess[id] || null }))
    .sort((a, b) => b.pts - a.pts);
}

function publicState(room) {
  const r = room.round;
  const out = {
    game: 'offmap', mode: 'mole', phase: r.phase, roundNum: r.roundNum, board: r.board, locations: r.board,
    moleCount: r.moles.length, molesLeft: r.phase === 'results' ? 0 : null,
    firstAskerId: r.firstAskerId, firstAskerName: r.names[r.firstAskerId],
    players: Object.keys(r.names).filter(id => room.players.some(p => p.id === id)).map(id => ({ id, name: r.names[id], alive: r.alive.includes(id), voted: r.phase === 'mole_vote' && !!r.votes[id] })),
    aliveCount: r.alive.length,
    voteUnlockAt: r.voteUnlockAt, serverNow: Date.now(),
    voteRequestCount: r.voteRequests.length, voteRequestNeeded: votersNeeded(room),
    tieNote: r.tieNote,
    gameOver: r.phase === 'mole_reveal' && (!molesLeft(r).length || weaselsWin(r)),
    history: r.history.map(h => ({ round: h.round, name: r.names[h.id], mole: h.mole }))
  };
  if (r.phase === 'mole_reveal' || r.phase === 'results') { out.last = r.last ? { ...r.last, name: r.names[r.last.id] } : null; out.revealAt = r.revealAt; }
  if (r.phase === 'results') {
    out.result = { reason: r.result.reason, location: r.location, weaselLocation: r.weaselLocation, moles: r.moles.map(id => r.names[id]), scores: scores(r) };
  }
  return out;
}

module.exports = { init, start, sendRole, advance, requestVote, castVote, next, onPlayerRemoved, publicState, maxMoles, PTS, _test: { resolve } };
