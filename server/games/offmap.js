// Off the Map — everyone shares a secret location and gets a job there, except the Weasel.
// Players question each other. Vote out the Weasel before they figure out where you are.

const { shuffle } = require('../util');
const { LOCATIONS } = require('../offmap-content');
const mole = require('./offmap-mole');

const MIN_PLAYERS = 3;
const TIMER_OPTIONS = [0, 5, 8, 10, 15];
const BOARD_SIZE = 20; // locations shown each round (always includes the real one)
const CAUGHT_GUESS_MS = 15000; // a caught Weasel gets 15 seconds to name the location
const CHAOS_WAIT_MS = 2 * 60 * 1000;
const CHAOS2_GAP_MS = 3 * 60 * 1000;  // second chaos unlocks 3 min after the first one lands (or is blocked)
const VOTE_LOCK_MS = 90 * 1000;       // nobody can open a vote in the first 1:30 of questions
let io = null;
let broadcast = () => {};

function init(socketIo, broadcastFn) { io = socketIo; broadcast = broadcastFn; mole.init(socketIo, broadcastFn); }
const isMole = (room) => !!(room.round && room.round.mode === 'mole');
// No round timer: the host calls the vote or a majority asks for one.
function defaultSettings() { return { chaos: false, chaosDelay: 10, chaosWait: true, decoy: false, mole: false, moles: 1, agent: false, comeback: false, hidden: false }; }
const AGENT_MIN_PLAYERS = 5;
function sanitizeSettings(s) {
  s = s || {};
  const d = parseInt(s.chaosDelay, 10);
  // chaosDelay 0 = random 3-20s, rolled fresh each time chaos is triggered
  // chaosWait: the chaos button stays locked for the first 2 minutes of questions
  // decoy: the Weasel doesn't know they're the Weasel; they get a similar (wrong) location. Chaos needs a Weasel who
  // knows, so it can't run alongside Decoy mode.
  // mole: Mole mode (reverse) replaces the single Weasel, so Chaos and Decoy are off with it
  const moleMode = !!s.mole;
  const m = parseInt(s.moles, 10);
  const decoy = !!s.decoy && !moleMode;
  return { chaos: !!s.chaos && !decoy && !moleMode, chaosDelay: d === 0 || (d >= 3 && d <= 20) ? d : 10, chaosWait: s.chaosWait !== false, decoy, mole: moleMode, moles: m >= 1 && m <= 3 ? m : 1, agent: !!s.agent && !moleMode, comeback: !!s.comeback && moleMode, hidden: !!s.hidden && moleMode };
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
// With decoyMode, the Weasel also gets a similar wrong location (same category) and a job there.
function deal(room, ids, spyId, decoyMode) {
  const pool = LOCATIONS.filter(l => l.name !== room.lastOffmapLocation);
  const loc = pool[Math.floor(Math.random() * pool.length)];
  room.lastOffmapLocation = loc.name;
  let decoyLoc = null;
  if (decoyMode) {
    const same = LOCATIONS.filter(l => l.cat === loc.cat && l.name !== loc.name);
    const from = same.length ? same : LOCATIONS.filter(l => l.name !== loc.name);
    decoyLoc = from[Math.floor(Math.random() * from.length)];
  }
  const keep = [loc, decoyLoc].filter(Boolean);
  const others = shuffle(LOCATIONS.filter(l => !keep.includes(l))).slice(0, BOARD_SIZE - keep.length);
  const board = shuffle([...keep, ...others]).map(l => l.name).sort((a, b) => a.localeCompare(b));
  const jobs = {};
  let deck = shuffle(loc.jobs);
  ids.filter(id => id !== spyId).forEach(id => {
    if (!deck.length) deck = shuffle(loc.jobs);
    jobs[id] = deck.shift();
  });
  const spyJob = decoyLoc ? decoyLoc.jobs[Math.floor(Math.random() * decoyLoc.jobs.length)] : null;
  return { location: loc.name, board, jobs, decoyLocation: decoyLoc ? decoyLoc.name : null, spyJob };
}

function start(room) {
  const ids = room.players.map(p => p.id);
  const ms = sanitizeSettings(room.settings.offmap);
  if (ms.mole) return mole.start(room, ms, nextAsker(room, ids));
  const spyId = pickSpy(room, ids);
  room.offmapRecentSpies = [...(room.offmapRecentSpies || []), spyId].slice(-4);
  const s = sanitizeSettings(room.settings.offmap);
  const d = deal(room, ids, spyId, s.decoy);
  // Double Agent: a crew member who knows who the Weasel is (not the location) and wins with them
  const agentPool = ids.filter(id => id !== spyId);
  const agentId = s.agent && ids.length >= AGENT_MIN_PLAYERS ? agentPool[Math.floor(Math.random() * agentPool.length)] : null;

  room.round = {
    game: 'offmap',
    phase: 'reveal',
    spyId,
    agentId,
    agentVotes: {},
    agentResult: null,
    location: d.location,
    board: d.board,
    pausedRemaining: null,
    jobs: d.jobs,
    decoy: s.decoy,
    decoyLocation: d.decoyLocation,
    spyJob: d.spyJob,
    voteUnlockAt: null,  // set when questions start
    spyHistory: [spyId], // who was the Weasel after each deal (start, chaos 1, chaos 2)
    chaosPending: 0,     // which chaos (1 or 2) is counting down
    chaos2UnlockAt: null,
    chaos2Used: false,
    chaosCount: 0,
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

// Which chaos the current Weasel could trigger next: 1, 2 or 0 (none left)
function chaosStage(r) {
  if (!r.chaosOn) return 0;
  if (!r.chaosUsed) return 1;
  if (r.chaos2UnlockAt && !r.chaos2Used) return 2;
  return 0;
}

function sendRole(room, id) {
  const r = room.round;
  const sid = socketOf(room, id);
  if (!sid) return;
  const isSpy = id === r.spyId;
  if (r.agentId && id === r.agentId) {
    io.to(sid).emit('your_role', { game: 'offmap', spy: false, agent: true, weaselName: r.names[r.spyId], weaselId: r.spyId, location: null, job: null, canChaos: false, chaosStage: 0, serverNow: Date.now() });
    return;
  }
  // Decoy mode: the Weasel looks like crew (with the decoy location) until they're caught or the round ends
  const hidden = isSpy && r.decoy && !['spy_guess', 'agent_vote', 'results'].includes(r.phase);
  const spy = isSpy && !hidden;
  const stage = isSpy && !hidden ? chaosStage(r) : 0;
  io.to(sid).emit('your_role', {
    game: 'offmap', spy,
    location: hidden ? r.decoyLocation : (spy ? null : r.location),
    job: hidden ? r.spyJob : (spy ? null : r.jobs[id]),
    canChaos: stage > 0 && !r.chaosPending, chaosStage: stage, chaosDelay: r.chaosDelay,
    chaosUnlockAt: stage === 2 ? r.chaos2UnlockAt : r.chaosUnlockAt, chaosAt: r.chaosAt,
    noEarlyGuess: spy && (r.noEarlyGuess === id || r.decoy), serverNow: Date.now()
  });
}

function resendPrivate(room, id) { if (!room.round) return; if (isMole(room)) mole.sendRole(room, id); else sendRole(room, id); }
function cleanup(room) { const r = room.round; if (r && isMole(room)) return mole.cleanup(room); if (!r) return; clearTimer(r); if (r.chaosTimer) { clearTimeout(r.chaosTimer); r.chaosTimer = null; } }

function clearTimer(r) { if (r.timer) { clearTimeout(r.timer); r.timer = null; } }

function startTimer(room, ms) {
  const r = room.round;
  clearTimer(r);
  r.endsAt = Date.now() + ms;
  r.timer = setTimeout(() => {
    if (room.round === r && r.phase === 'play') { r.phase = 'vote'; r.timer = null; r.pausedRemaining = 0; broadcast(room.code); }
  }, ms);
}

// Chaos: the Weasel can re-deal the whole round. Chaos 1 can be stopped by a vote opening during its delay.
// Chaos 2 unlocks 3 min after chaos 1 and can't be stopped by a vote.
function causeChaos(room, playerId) {
  if (isMole(room)) return;
  const r = room.round;
  if (!r || r.phase !== 'play' || playerId !== r.spyId || r.chaosPending) return;
  const stage = chaosStage(r);
  if (!stage) return;
  if (stage === 1) {
    if (r.chaosUnlockAt && Date.now() < r.chaosUnlockAt) return;
    r.chaosUsed = true;
  } else {
    if (Date.now() < r.chaos2UnlockAt) return;
    r.chaos2Used = true;
  }
  r.chaosPending = stage;
  r.chaosCauser = playerId;
  sendRole(room, playerId); // hides the button on their phone right away
  r.chaosTimer = setTimeout(() => {
    r.chaosTimer = null;
    r.chaosPending = 0;
    if (room.round !== r) return;
    if (stage === 1 && r.phase !== 'play') return;
    if (stage === 2 && !['play', 'vote'].includes(r.phase)) return;
    fireChaos(room);
    broadcast(room.code);
  }, r.chaosDelay === 0 ? Math.round(3000 + Math.random() * 17000) : (r.chaosDelay || 10) * 1000);
}

function fireChaos(room) {
  const r = room.round;
  const ids = room.players.map(p => p.id);
  const old = r.spyId;
  // Fully random re-pick across everyone (the old Weasel has the same 1-in-N chance as anyone)
  const pickFrom = ids.filter(id => id !== r.agentId);
  const spyId = pickFrom[Math.floor(Math.random() * pickFrom.length)];
  const d = deal(room, ids, spyId, false);
  Object.assign(r, { spyId, location: d.location, board: d.board, jobs: d.jobs });
  // Fairness history tracks who ended up as the Weasel
  const hist = room.offmapRecentSpies || [];
  if (hist.length) hist[hist.length - 1] = spyId;
  r.votes = {};
  r.voteRequests = [];
  r.phase = 'play';
  r.chaosFired = true;
  r.chaosAt = Date.now();
  r.chaosCount++;
  r.spyHistory.push(spyId);
  if (r.chaosCount === 1) r.chaos2UnlockAt = r.chaosAt + CHAOS2_GAP_MS;
  // Backfire: whoever caused chaos and is still the Weasel loses the early guess...
  // ...unless they've been the Weasel for all three deals in a row, then they get it back.
  const threeInARow = r.spyHistory.length === 3 && r.spyHistory.every(x => x === spyId);
  if (threeInARow) r.noEarlyGuess = null;
  else if (spyId === r.chaosCauser) r.noEarlyGuess = spyId;
  room.players.forEach(p => sendRole(room, p.id));
}

function openVote(room) {
  const r = room.round;
  // The vote beat the first chaos: cancel it. It still counts as used, and chaos 2 unlocks 3 min from now.
  if (r.chaosTimer && r.chaosPending === 1) {
    clearTimeout(r.chaosTimer); r.chaosTimer = null; r.chaosPending = 0; r.chaosBlocked = true;
    r.chaos2UnlockAt = Date.now() + CHAOS2_GAP_MS;
    sendRole(room, r.spyId);
  }
  r.pausedRemaining = r.endsAt ? Math.max(0, r.endsAt - Date.now()) : null;
  clearTimer(r);
  r.voteRequests = [];
  r.phase = 'vote';
}

// Anyone can quietly ask for a vote. When a majority of players (host included) ask, voting opens.
const votesNeeded = (room) => Math.floor(room.players.length / 2) + 1;
const voteLocked = (r) => !!(r.voteUnlockAt && Date.now() < r.voteUnlockAt);
function requestVote(room, playerId, on) {
  if (isMole(room)) return mole.requestVote(room, playerId, on);
  const r = room.round;
  if (!r || r.phase !== 'play' || !room.players.some(p => p.id === playerId)) return;
  if (voteLocked(r)) return;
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
  if (isMole(room)) return mole.advance(room);
  if (r.phase === 'reveal') {
    r.phase = 'play';
    r.chaosUnlockAt = r.chaosOn && r.chaosWait ? Date.now() + CHAOS_WAIT_MS : null;
    r.voteUnlockAt = Date.now() + VOTE_LOCK_MS;
    if (r.chaosOn) sendRole(room, r.spyId);
    if (r.minutes) startTimer(room, r.minutes * 60 * 1000);
  } else if (r.phase === 'play') {
    if (voteLocked(r)) return;
    openVote(room);
  } else if (r.phase === 'vote') {
    tally(room);
  } else if (r.phase === 'agent_vote') {
    closeAgentVote(room);
  }
}

function vote(room, playerId, targetId) {
  if (isMole(room)) return;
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
  if (r.decoy) sendRole(room, r.spyId); // Decoy mode: now they find out they were the Weasel
  clearTimer(r);
  r.endsAt = Date.now() + CAUGHT_GUESS_MS;
  r.timer = setTimeout(() => {
    if (room.round === r && r.phase === 'spy_guess') { finish(room, 'crew', 'guess_timeout'); broadcast(room.code); }
  }, CAUGHT_GUESS_MS + 300);
}

function spyGuess(room, playerId, location) {
  if (isMole(room)) return;
  const r = room.round;
  if (!r || playerId !== r.spyId || !['play', 'spy_guess'].includes(r.phase)) return;
  if (r.phase === 'play' && (r.noEarlyGuess === playerId || r.decoy)) return; // chaos penalty / decoy Weasel doesn't know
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
  // Double Agent bonus round: before results, everyone votes on who was covering for the Weasel
  const agentHere = r.agentId && room.players.some(p => p.id === r.agentId) && room.players.length >= 3;
  if (agentHere && !['spy_left', 'no_crew'].includes(reason)) r.agentVotes = {}, r.phase = 'agent_vote';
  else r.phase = 'results';
  if (r.decoy) sendRole(room, r.spyId);
}

// Bonus vote: who was the Double Agent? The Weasel is already revealed, so they can't be picked.
function agentVote(room, playerId, targetId) {
  const r = room.round;
  if (!r || r.phase !== 'agent_vote') return;
  if (!room.players.some(p => p.id === playerId) || !room.players.some(p => p.id === targetId)) return;
  if (playerId === targetId || targetId === r.spyId) return;
  r.agentVotes[playerId] = targetId;
  if (room.players.every(p => r.agentVotes[p.id])) closeAgentVote(room);
}
function closeAgentVote(room) {
  const r = room.round;
  if (!r || r.phase !== 'agent_vote') return;
  const counts = {};
  Object.values(r.agentVotes).forEach(t => { counts[t] = (counts[t] || 0) + 1; });
  const max = Math.max(0, ...Object.values(counts));
  const top = Object.keys(counts).filter(id => counts[id] === max);
  const caught = max > 0 && top.length === 1 && top[0] === r.agentId;
  // Crew who named the right person get +1; an Agent who slips away gets +2
  const spotted = Object.keys(r.agentVotes).filter(v => r.agentVotes[v] === r.agentId && v !== r.spyId);
  r.agentResult = { caught, counts, spotted, topId: top.length === 1 ? top[0] : null };
  r.phase = 'results';
}

function onPlayerRemoved(room, id) {
  if (isMole(room)) return mole.onPlayerRemoved(room, id);
  const r = room.round;
  if (!r || r.game !== 'offmap' || r.phase === 'results') return;
  if (r.phase === 'agent_vote') {
    delete r.agentVotes[id];
    Object.keys(r.agentVotes).forEach(v => { if (r.agentVotes[v] === id) delete r.agentVotes[v]; });
    if (id === r.agentId) { r.agentResult = { caught: false, counts: {}, spotted: [], left: true }; r.phase = 'results'; return; }
    if (room.players.every(p => r.agentVotes[p.id])) closeAgentVote(room);
    return;
  }
  if (id === r.spyId) return finish(room, 'crew', 'spy_left');
  if (id === r.agentId) r.agentLeft = true;
  delete r.votes[id];
  r.voteRequests = (r.voteRequests || []).filter(x => x !== id);
  if (r.phase === 'play' && r.voteRequests.length && r.voteRequests.length >= votesNeeded(room)) openVote(room);
  Object.keys(r.votes).forEach(v => { if (r.votes[v] === id) delete r.votes[v]; });
  if (room.players.length < 2) return finish(room, 'spy', 'no_crew');
  if (r.phase === 'vote' && room.players.every(p => r.votes[p.id])) tally(room);
}

function publicState(room) {
  if (isMole(room)) return mole.publicState(room);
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
    chaosCount: r.chaosCount || 0,
    decoy: !!r.decoy,
    agentOn: !!r.agentId,
    voteUnlockAt: r.voteUnlockAt || null,
    accusedId: r.phase === 'spy_guess' ? r.accusedId : null,
    accusedName: r.phase === 'spy_guess' ? r.names[r.accusedId] : null,
    result: null
  };
  if (r.phase === 'agent_vote') {
    s.agentVotedIds = Object.keys(r.agentVotes);
    s.pre = { winner: r.result.winner, reason: r.result.reason, spyId: r.spyId, spyName: r.names[r.spyId], location: r.location, spyGuess: r.spyGuess || null, accusedName: r.accusedId ? r.names[r.accusedId] : null };
  }
  if (r.phase === 'results') {
    s.result = {
      ...r.result,
      spyId: r.spyId,
      spyName: r.names[r.spyId],
      location: r.location,
      spyGuess: r.spyGuess || null,
      chaos: !!r.chaosFired,
      chaosCount: r.chaosCount || 0,
      decoyLocation: r.decoy ? r.decoyLocation : null,
      chaosBlocked: !!r.chaosBlocked,
      agent: r.agentId ? { id: r.agentId, name: r.names[r.agentId], ...(r.agentResult || { caught: false, counts: {}, spotted: [], skipped: true }), spottedNames: ((r.agentResult || {}).spotted || []).map(x => r.names[x]) } : null,
      accusedName: r.accusedId ? r.names[r.accusedId] : null,
      roles: Object.keys(r.names).map(id => ({ id, name: r.names[id], job: id === r.spyId ? (r.decoy ? 'WEASEL (thought: ' + r.spyJob + ')' : 'WEASEL') : id === r.agentId ? 'DOUBLE AGENT' : r.jobs[id], votes: (r.voteCounts || {})[id] || 0 }))
    };
  }
  return s;
}

module.exports = {
  moleVote: (room, id, suspect, loc) => { if (isMole(room)) mole.castVote(room, id, suspect, loc); },
  moleComeback: (room, id, loc) => { if (isMole(room)) mole.comebackGuess(room, id, loc); },
  moleEndVote: (room, id, end) => { if (isMole(room)) mole.endVote(room, id, end); },
  agentVote, init, defaultSettings, sanitizeSettings, start, advance, cancelVote, requestVote, vote, spyGuess, causeChaos,
  resendPrivate, onPlayerRemoved, publicState, cleanup, MIN_PLAYERS, TIMER_OPTIONS, _test: { fireChaos }
};
