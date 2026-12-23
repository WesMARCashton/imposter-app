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
const PTS = { rightSuspect: 1, rightLocation: 3, moleSurvive: 1, lastMole: 2, comeback: 2 };
const COMEBACK_MS = 10 * 1000; // voted-out player's last-chance guess

let io = null;
let broadcast = () => {};
function init(socketIo, bc) { io = socketIo; if (bc) broadcast = bc; }

const socketOf = (room, id) => { const p = room.players.find(x => x.id === id); return p && p.socketId; };
const connected = (room, id) => room.players.some(p => p.id === id && p.connected !== false);
const maxMoles = (n) => Math.max(1, Math.floor((n - 1) / 2));

function start(room, s, firstAskerId) {
  const ids = room.players.map(p => p.id);
  // Hidden count: the game secretly picks 1..max Weasels, so even the host doesn't know
  const count = s.hidden ? 1 + Math.floor(Math.random() * maxMoles(ids.length)) : Math.min(Math.max(1, s.moles || 1), maxMoles(ids.length));
  const moles = shuffle(ids).slice(0, count);
  const { loc, wloc, board, jobs } = dealLocations(room, ids, moles);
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
    comeback: !!s.comeback, // voted out -> 10s location guess; right = back in with a fresh 50/50 role
    hidden: !!s.hidden,     // nobody knows how many Weasels; everyone votes to keep going or end after each elimination
    cb: null,
    cbTimer: null,
    comebacks: [],
    reshuffleAt: null,
    reshuffles: 0,
    endVotes: {},
    result: null
  };
  room.phase = 'playing';
  room.players.forEach(p => sendRole(room, p.id));
}

// New crew location + similar Weasel location + board + jobs for the given players
function dealLocations(room, ids, moles) {
  const avoid = [room.lastOffmapLocation, room.round && room.round.location, room.round && room.round.weaselLocation];
  const pool = LOCATIONS.filter(l => !avoid.includes(l.name));
  const loc = pool[Math.floor(Math.random() * pool.length)];
  room.lastOffmapLocation = loc.name;
  // The Weasels' location: similar (same category) but different
  const same = LOCATIONS.filter(l => l.cat === loc.cat && l !== loc && !avoid.includes(l.name));
  const from = same.length ? same : LOCATIONS.filter(l => l !== loc);
  const wloc = from[Math.floor(Math.random() * from.length)];
  const others = shuffle(LOCATIONS.filter(l => l !== loc && l !== wloc)).slice(0, BOARD_SIZE - 2);
  const board = shuffle([loc, wloc, ...others]).map(l => l.name).sort((a, b) => a.localeCompare(b));
  const crewDeck = shuffle(loc.jobs), wDeck = shuffle(wloc.jobs);
  const jobs = {};
  let ci = 0, wi = 0;
  ids.forEach(id => { jobs[id] = moles.includes(id) ? wDeck[wi++ % wDeck.length] : crewDeck[ci++ % crewDeck.length]; });
  return { loc, wloc, board, jobs };
}

function sendRole(room, id) {
  const r = room.round; const sid = socketOf(room, id);
  if (!r || !sid) return;
  const mole = r.moles.includes(id);
  io.to(sid).emit('your_role', {
    game: 'offmap', mode: 'mole', mole, spy: false,
    location: mole ? r.weaselLocation : r.location, job: r.jobs[id],
    alive: r.alive.includes(id), moleCount: r.hidden ? null : r.moles.length, hidden: r.hidden,
    comebackGuess: r.phase === 'comeback' && r.cb && r.cb.id === id ? { target: mole ? 'crew' : 'weasels', endsAt: r.cb.endsAt } : null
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
  const tallyList = Object.entries(tally).map(([id, n]) => ({ name: r.names[id], n })).sort((a, b) => b.n - a.n);
  if (r.comeback) {
    // Nobody sees their role yet. They get 10 seconds to guess the other side's location.
    r.phase = 'comeback';
    r.cb = { id: out, endsAt: Date.now() + COMEBACK_MS, tally: tallyList };
    clearCb(r);
    r.cbTimer = setTimeout(() => {
      if (room.round === r && r.phase === 'comeback') { eliminate(room, out, tallyList, { missed: 'timeout' }); broadcast(room.code); }
    }, COMEBACK_MS + 400);
    sendRole(room, out);
    return;
  }
  eliminate(room, out, tallyList);
}

function clearCb(r) { if (r.cbTimer) { clearTimeout(r.cbTimer); r.cbTimer = null; } }
function cleanup(room) { if (room.round) clearCb(room.round); }

function eliminate(room, out, tallyList, extra) {
  const r = room.round;
  clearCb(r);
  r.alive = r.alive.filter(x => x !== out);
  const wasMole = r.moles.includes(out);
  // Moles still in after this vote survived the round
  molesLeft(r).forEach(m => { r.points[m] += PTS.moleSurvive; });
  if (wasMole && molesLeft(r).length === 0) r.points[out] += PTS.lastMole;
  r.last = { id: out, mole: wasMole, tally: tallyList, ...(extra || {}) };
  r.history.push({ round: r.roundNum, id: out, mole: wasMole });
  r.cb = null;
  r.endVotes = {};
  r.phase = 'mole_reveal';
  r.revealAt = Date.now();
  sendRole(room, out);
}

// Voted-out player's 10-second guess. Weasel guesses the crew's location; crew guesses the Weasels' location.
function comebackGuess(room, id, loc) {
  const r = room.round;
  if (!r || r.phase !== 'comeback' || !r.cb || r.cb.id !== id || !r.board.includes(loc)) return;
  const wasMole = r.moles.includes(id);
  const answer = wasMole ? r.location : r.weaselLocation;
  if (loc !== answer) return eliminate(room, id, r.cb.tally, { missed: loc });
  clearCb(r);
  // Back in, and the whole table is reshuffled: new locations, new jobs, and every player still in
  // is re-dealt: same number of Weasels still in, but on random people. Eliminated players keep their revealed role.
  // Points carry over.
  const gone = r.moles.filter(x => !r.alive.includes(x));
  const newMoles = shuffle(r.alive).slice(0, molesLeft(r).length);
  const d = dealLocations(room, r.alive, newMoles);
  r.moles = [...gone, ...newMoles];
  r.location = d.loc.name;
  r.weaselLocation = d.wloc.name;
  r.board = d.board;
  Object.assign(r.jobs, d.jobs);
  r.lastGuess = {};
  r.reshuffleAt = Date.now();
  r.reshuffles++;
  const nowMole = newMoles.includes(id);
  r.points[id] += PTS.comeback;
  r.comebacks.push({ id, round: r.roundNum, was: wasMole ? 'mole' : 'crew', now: nowMole ? 'mole' : 'crew' });
  r.last = { id, back: true, tally: r.cb.tally };
  r.cb = null;
  r.phase = 'mole_reveal';
  r.revealAt = Date.now();
  r.alive.forEach(x => sendRole(room, x));
}

// Hidden count: after each elimination everyone still in taps Keep going or End game.
// One Keep going = keep going. Everyone on End = the game ends.
function endVote(room, id, end) {
  const r = room.round;
  if (!r || !r.hidden || r.phase !== 'mole_reveal' || !r.last || r.last.back || !r.alive.includes(id)) return;
  if (!end) { r.endVotes = {}; return next(room, true); }
  r.endVotes[id] = true;
  if (r.alive.filter(x => connected(room, x)).every(x => r.endVotes[x])) {
    finish(room, molesLeft(r).length ? 'moles_survived' : 'crew_called_it');
  }
}

function finish(room, reason) {
  const r = room.round;
  clearCb(r);
  Object.keys(r.lastGuess).forEach(id => { if (r.lastGuess[id] === r.weaselLocation) r.points[id] += PTS.rightLocation; });
  r.result = { reason };
  r.phase = 'results';
}

function next(room, keepGoing) {
  const r = room.round;
  if (r.phase !== 'mole_reveal') return;
  // Hidden mode: after a real elimination the table decides (endVote), not the host button
  if (r.hidden && r.last && !r.last.back && !keepGoing) return;
  if (!r.hidden && !molesLeft(r).length) return finish(room, 'all_caught');
  if (weaselsWin(r)) return finish(room, 'moles_took_over');
  if (r.alive.length < 2) return finish(room, molesLeft(r).length ? 'moles_took_over' : 'all_caught');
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
  if (r.cb && r.cb.id === id) { clearCb(r); r.cb = null; r.phase = 'play'; r.votes = {}; }
  delete r.endVotes[id];
  if (!r.hidden && (!r.moles.length || !molesLeft(r).length)) { finish(room, 'all_caught'); return; }
  if (r.alive.length < 2) { finish(room, molesLeft(r).length ? 'moles_took_over' : 'all_caught'); return; }
  if (r.phase !== 'mole_reveal' && weaselsWin(r)) { finish(room, 'moles_took_over'); return; }
  if (r.phase === 'mole_reveal' && r.hidden && r.alive.filter(x => connected(room, x)).every(x => r.endVotes[x]) && Object.keys(r.endVotes).length) { finish(room, molesLeft(r).length ? 'moles_survived' : 'crew_called_it'); return; }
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
    moleCount: r.hidden && r.phase !== 'results' ? null : r.moles.length, molesLeft: r.phase === 'results' ? 0 : null,
    molesLeftNow: r.hidden && r.phase !== 'results' ? null : molesLeft(r).length,
    hidden: r.hidden, comebackOn: r.comeback, reshuffleAt: r.reshuffleAt,
    cb: r.phase === 'comeback' && r.cb ? { id: r.cb.id, name: r.names[r.cb.id], endsAt: r.cb.endsAt, tally: r.cb.tally } : null,
    endVoteCount: Object.keys(r.endVotes || {}).length,
    endVoted: Object.keys(r.endVotes || {}),
    firstAskerId: r.firstAskerId, firstAskerName: r.names[r.firstAskerId],
    players: Object.keys(r.names).filter(id => room.players.some(p => p.id === id)).map(id => ({ id, name: r.names[id], alive: r.alive.includes(id), voted: r.phase === 'mole_vote' && !!r.votes[id] })),
    aliveCount: r.alive.length,
    voteUnlockAt: r.voteUnlockAt, serverNow: Date.now(),
    voteRequestCount: r.voteRequests.length, voteRequestNeeded: votersNeeded(room),
    tieNote: r.tieNote,
    gameOver: r.phase === 'mole_reveal' && (r.last && r.last.back ? ((!r.hidden && !molesLeft(r).length) || weaselsWin(r)) : ((!r.hidden && !molesLeft(r).length) || weaselsWin(r))),
    history: r.history.map(h => ({ round: h.round, name: r.names[h.id], mole: h.mole }))
  };
  if (r.phase === 'mole_reveal' || r.phase === 'results') { out.last = r.last ? { ...r.last, name: r.names[r.last.id] } : null; out.revealAt = r.revealAt; }
  if (r.phase === 'results') out.comebacks = r.comebacks.map(c => ({ ...c, name: r.names[c.id] }));
  if (r.phase === 'results') {
    out.result = { reason: r.result.reason, location: r.location, weaselLocation: r.weaselLocation, moles: r.moles.map(id => r.names[id]), scores: scores(r) };
  }
  return out;
}

module.exports = { comebackGuess, endVote, cleanup, init, start, sendRole, advance, requestVote, castVote, next, onPlayerRemoved, publicState, maxMoles, PTS, _test: { resolve } };
