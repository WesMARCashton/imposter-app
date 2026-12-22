const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const { CATEGORY_LABELS, pickWordPair } = require('./words');
const { shuffle: fisherYatesShuffle, genId } = require('./util');
const offmap = require('./games/offmap');
const clue = require('./games/clue');
const target = require('./games/target');
const werewolf = require('./games/werewolf');
const calledshot = require('./games/calledshot');
const codenames = require('./games/codenames');
const coup = require('./games/coup');
const liarsdice = require('./games/liarsdice');
const scatter = require('./games/scatter');
const lying = require('./games/lying');
const sketchy = require('./games/sketchy');
const auth = require('./auth');
const stats = require('./stats');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;
offmap.init(io, (code) => broadcastRoom(code));
clue.init(io);
target.init(io);
werewolf.init(io, (code) => broadcastRoom(code));
calledshot.init(io);
codenames.init(io);
coup.init(io);
liarsdice.init(io);
scatter.init(io, (code) => broadcastRoom(code));
lying.init(io, (code) => broadcastRoom(code));
sketchy.init(io, (code) => broadcastRoom(code));
const MODULES = { offmap, clue, target, werewolf, calledshot, codenames, coup, liarsdice, scatter, lying, sketchy };
const GAMES = ['undercover', ...Object.keys(MODULES)];
const moduleOf = (room) => room && room.round && MODULES[room.round.game];

app.set('trust proxy', 1);
auth.init().then(() => stats.init());
app.use(auth.router());
app.use(stats.router());
app.use(express.static(path.join(__dirname, '..', 'public')));
app.get('/health', (req, res) => res.json({ status: 'ok' }));

// ---- Room store (in-memory) ----
// rooms[code] = {
//   code, hostId, phase, settings,
//   players: [{id, name, connected, socketId}],
//   round: { assignments, order, readyIds, votes, eliminatedId, mrWhiteId, mrWhiteGuess, winner }
// }
const rooms = {};

function genCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = Array.from({ length: 5 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  } while (rooms[code]);
  return code;
}

function publicRoom(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    phase: room.phase,
    settings: room.settings,
    players: room.players.map(p => ({ id: p.id, name: p.name, connected: p.connected, pid: stats.pidOf(p.email) })),
    round: moduleOf(room) ? moduleOf(room).publicState(room) : room.round ? {
      phase: room.round.phase,
      order: room.round.order,
      totalCount: room.players.length,
      votesCount: room.round.votes ? Object.keys(room.round.votes).length : 0,
      eliminatedId: room.round.eliminatedId || null,
      mrWhiteId: room.round.phase === 'results' ? room.round.mrWhiteId : undefined,
      winner: room.round.winner || null,
      revealedRoles: room.round.phase === 'results' ? room.round.publicRoles : undefined,
      awaitingMrWhiteGuess: room.round.awaitingMrWhiteGuess || false,
      category: room.round.category
    } : null
  };
}

function broadcastRoom(code) {
  const room = rooms[code];
  if (!room) return;
  io.to(code).emit('room_update', publicRoom(room));
  const mod = moduleOf(room);
  if (mod && mod.syncPrivate) mod.syncPrivate(room);
  stats.maybeRecord(room); // saves finished games for signed-in players (once per game)
}

function findRoomByPlayer(playerId) {
  for (const code in rooms) {
    if (rooms[code].players.some(p => p.id === playerId)) return rooms[code];
  }
  return null;
}

io.on('connection', (socket) => {
  // Signed-in players always use their saved display name.
  socket.data.userP = auth.userFromCookie(socket.handshake.headers.cookie);
  socket.on('create_room', async ({ name }, cb) => {
    const u = await socket.data.userP;
    if (u) name = u.name;
    if (!name || !name.trim()) return cb({ ok: false, error: 'Name required' });
    const code = genCode();
    const playerId = genId();
    rooms[code] = {
      code,
      hostId: playerId,
      phase: 'lobby',
      settings: { game: 'undercover', imposterCount: 1, mrWhite: false, difficulty: 'medium', offmap: offmap.defaultSettings(), clue: clue.defaultSettings(), target: target.defaultSettings(), werewolf: werewolf.defaultSettings(), calledshot: calledshot.defaultSettings(), liarsdice: liarsdice.defaultSettings(), scatter: scatter.defaultSettings(), lying: lying.defaultSettings(), sketchy: sketchy.defaultSettings() },
      players: [{ id: playerId, name: name.trim().slice(0, 20), connected: true, socketId: socket.id, email: u ? u.email : null }],
      round: null
    };
    socket.join(code);
    socket.data.playerId = playerId;
    socket.data.roomCode = code;
    cb({ ok: true, code, playerId });
    broadcastRoom(code);
  });

  socket.on('join_room', async ({ code, name }, cb) => {
    const u = await socket.data.userP;
    if (u) name = u.name;
    code = (code || '').toUpperCase().trim();
    const room = rooms[code];
    if (!room) return cb({ ok: false, error: 'Room not found' });
    if (room.phase !== 'lobby') return cb({ ok: false, error: 'Game already in progress' });
    if (!name || !name.trim()) return cb({ ok: false, error: 'Name required' });
    const playerId = genId();
    room.players.push({ id: playerId, name: name.trim().slice(0, 20), connected: true, socketId: socket.id, email: u ? u.email : null });
    socket.join(code);
    socket.data.playerId = playerId;
    socket.data.roomCode = code;
    cb({ ok: true, code, playerId });
    broadcastRoom(code);
  });

  socket.on('rejoin_room', ({ code, playerId }, cb) => {
    code = (code || '').toUpperCase().trim();
    const room = rooms[code];
    if (!room) return cb({ ok: false, error: 'Room not found' });
    const player = room.players.find(p => p.id === playerId);
    if (!player) return cb({ ok: false, error: 'Player not found' });
    player.connected = true;
    player.socketId = socket.id;
    if (socket.data.userP) socket.data.userP.then(u => { if (u) player.email = u.email; });
    socket.join(code);
    socket.data.playerId = playerId;
    socket.data.roomCode = code;
    cb({ ok: true, code, playerId, room: publicRoom(room) });
    // If mid-round, resend private role info
    if (moduleOf(room)) {
      moduleOf(room).resendPrivate(room, playerId);
    } else if (room.round && room.round.assignments && room.round.assignments[playerId]) {
      socket.emit('your_role', room.round.assignments[playerId]);
    }
    broadcastRoom(code);
  });

  // Host can remove anyone (e.g. an inactive phone), in the lobby or mid-game.
  socket.on('kick_player', ({ code, playerId, targetId }) => {
    const room = rooms[code];
    if (!room || room.hostId !== playerId || targetId === playerId) return;
    const target = room.players.find(p => p.id === targetId);
    if (!target) return;
    if (target.socketId) io.to(target.socketId).emit('kicked', { code });
    if (room.phase === 'lobby') room.players = room.players.filter(p => p.id !== targetId);
    else removePlayer(room, targetId);
    broadcastRoom(code);
  });

  socket.on('update_settings', ({ code, playerId, settings }) => {
    const room = rooms[code];
    if (!room || room.hostId !== playerId || room.phase !== 'lobby') return;
    if (GAMES.includes(settings.game)) room.settings.game = settings.game;
    if (settings.offmap) room.settings.offmap = offmap.sanitizeSettings(settings.offmap);
    if (settings.target) room.settings.target = target.sanitizeSettings(settings.target);
    if (settings.werewolf) room.settings.werewolf = werewolf.sanitizeSettings(settings.werewolf);
    if (settings.calledshot) room.settings.calledshot = calledshot.sanitizeSettings(settings.calledshot);
    if (settings.liarsdice) room.settings.liarsdice = liarsdice.sanitizeSettings(settings.liarsdice);
    if (settings.scatter) room.settings.scatter = scatter.sanitizeSettings(settings.scatter);
    if (settings.lying) room.settings.lying = lying.sanitizeSettings(settings.lying);
    if (settings.sketchy) room.settings.sketchy = sketchy.sanitizeSettings(settings.sketchy);
    const maxImposters = Math.max(1, Math.floor(room.players.length / 3));
    room.settings.imposterCount = Math.min(Math.max(1, settings.imposterCount || 1), maxImposters);
    room.settings.mrWhite = !!settings.mrWhite;
    room.settings.difficulty = ['easy', 'medium', 'hard', 'all'].includes(settings.difficulty) ? settings.difficulty : 'medium';
    broadcastRoom(code);
  });

  socket.on('start_game', ({ code, playerId }, cb) => {
    const room = rooms[code];
    if (!room || room.hostId !== playerId) return cb && cb({ ok: false, error: 'Not host' });
    if (room.round) return cb && cb({ ok: false, error: 'Game already running' });
    const mod = MODULES[room.settings.game];
    if (mod) {
      if (room.players.length < mod.MIN_PLAYERS) return cb && cb({ ok: false, error: `Need at least ${mod.MIN_PLAYERS} players` });
      if (mod.MAX_PLAYERS && room.players.length > mod.MAX_PLAYERS) return cb && cb({ ok: false, error: `Max ${mod.MAX_PLAYERS} players for this game` });
      mod.start(room);
      cb && cb({ ok: true });
      broadcastRoom(code);
      return;
    }
    if (room.players.length < 3) return cb && cb({ ok: false, error: 'Need at least 3 players' });

    const ids = room.players.map(p => p.id);
    const rolePool = fisherYatesShuffle(ids);

    let mrWhiteId = null;
    let pool = rolePool;
    if (room.settings.mrWhite) {
      mrWhiteId = pool[0];
      pool = pool.slice(1);
    }
    const impCount = Math.min(room.settings.imposterCount, Math.max(1, Math.floor(pool.length / 2)));
    const imposterIds = pool.slice(0, impCount);
    const civilianIds = pool.slice(impCount);

    const speakingOrderIds = fisherYatesShuffle(ids);

    const [civWord, impWord] = pickWordPair(room.settings.difficulty);
    const assignments = {};
    civilianIds.forEach(id => { assignments[id] = { role: 'civilian', word: civWord }; });
    imposterIds.forEach(id => { assignments[id] = { role: 'imposter', word: impWord }; });
    if (mrWhiteId) assignments[mrWhiteId] = { role: 'mrwhite', word: null };

    room.round = {
      assignments,
      order: speakingOrderIds.map(id => room.players.find(p => p.id === id).name),
      orderIds: speakingOrderIds,
      votes: {},
      eliminatedId: null,
      mrWhiteId,
      civilianIds, imposterIds,
      civWord, impWord,
      phase: 'reveal',
      category: CATEGORY_LABELS[room.settings.difficulty],
      awaitingMrWhiteGuess: false,
      winner: null,
      publicRoles: null
    };
    room.phase = 'reveal';

    // Send each player their private role
    room.players.forEach(p => {
      const info = assignments[p.id];
      io.to(p.socketId).emit('your_role', {
        role: info.role,
        word: info.word,
        category: CATEGORY_LABELS[room.settings.difficulty]
      });
    });

    cb && cb({ ok: true });
    broadcastRoom(code);
  });

  socket.on('advance_phase', ({ code, playerId, to }) => {
    const room = rooms[code];
    if (moduleOf(room)) return;
    if (!room || room.hostId !== playerId || !room.round) return;
    const allowed = { reveal: 'order', order: 'discuss', discuss: 'vote' };
    if (allowed[room.round.phase] === to) {
      room.round.phase = to;
      broadcastRoom(code);
    }
  });

  socket.on('cast_vote', ({ code, playerId, targetId }) => {
    const room = rooms[code];
    if (moduleOf(room)) return;
    if (!room || !room.round || room.round.phase !== 'vote') return;
    room.round.votes[playerId] = targetId;
    if (Object.keys(room.round.votes).length >= room.players.length) {
      resolveVote(room);
    }
    broadcastRoom(code);
  });

  socket.on('force_tally', ({ code, playerId }) => {
    const room = rooms[code];
    if (moduleOf(room)) return;
    if (!room || room.hostId !== playerId || !room.round || room.round.phase !== 'vote') return;
    resolveVote(room);
    broadcastRoom(code);
  });

  socket.on('mrwhite_guess', ({ code, playerId, guess }) => {
    const room = rooms[code];
    if (moduleOf(room)) return;
    if (!room || !room.round || room.round.mrWhiteId !== playerId) return;
    room.round.awaitingMrWhiteGuess = false;
    const correct = guess && guess.trim().toLowerCase() === room.round.civWord.toLowerCase();
    room.round.winner = correct ? 'mrwhite' : computeWinnerAfterElimination(room);
    finalizeResults(room);
    broadcastRoom(code);
  });


  socket.on('client_error', (info) => {
    try { console.error('[client_error]', JSON.stringify(info).slice(0, 1500)); } catch (e) { /* ignore */ }
  });

  // ---- Werewolf / Called Shot ----
  const modAction = (game, ev, fn, hostOnly) => socket.on(ev, (d) => {
    const room = d && rooms[d.code];
    if (!room || !room.round || room.round.game !== game) return;
    if (hostOnly && room.hostId !== d.playerId) return;
    fn(room, d, room.hostId === d.playerId);
    broadcastRoom(d.code);
  });
  modAction('sketchy', 'sk_begin', (room) => sketchy.beginDrawing(room), true);
  modAction('sketchy', 'sk_vote', (room, d) => sketchy.vote(room, d.playerId, d.target));
  modAction('sketchy', 'sk_closevote', (room) => sketchy.closeVote(room), true);
  modAction('sketchy', 'sk_guess', (room, d) => sketchy.guess(room, d.playerId, d.word));
  modAction('sketchy', 'sk_again', (room) => sketchy.again(room), true);
  modAction('sketchy', 'sk_end', (room, d) => sketchy.endStroke(room, d.playerId, d.pts));
  // Live stroke points: relay to everyone else, no full room update.
  socket.on('sk_pts', (d) => {
    const room = d && rooms[d.code];
    if (!room || !room.round || room.round.game !== 'sketchy') return;
    const out = sketchy.addPoints(room, d.playerId, d.pts);
    if (out) socket.to(d.code).emit('sk_live', out);
  });
  socket.on('sk_cancel', (d) => {
    const room = d && rooms[d.code];
    if (!room || !room.round || room.round.game !== 'sketchy') return;
    if (sketchy.cancelStroke(room, d.playerId)) socket.to(d.code).emit('sk_live_clear', {});
  });
  modAction('lying', 'lc_openvote', (room) => lying.openVote(room), true);
  modAction('lying', 'lc_vote', (room, d) => lying.vote(room, d.playerId, d.target));
  modAction('lying', 'lc_closevote', (room) => lying.closeVote(room), true);
  modAction('lying', 'lc_next', (room) => lying.next(room), true);
  modAction('werewolf', 'ww_advance', (room) => werewolf.advance(room), true);
  modAction('werewolf', 'ww_alpha', (room, d) => werewolf.alphaMode(room, d.playerId, d.on));
  modAction('werewolf', 'ww_night', (room, d) => werewolf.nightPick(room, d.playerId, d.target));
  modAction('werewolf', 'ww_vote', (room, d) => werewolf.dayVote(room, d.playerId, d.target));
  modAction('werewolf', 'ww_chat', (room, d) => werewolf.packChat(room, d.playerId, d.msg));
  // Codenames
  modAction('codenames', 'cn_shuffle', (room) => codenames.shuffleTeams(room), true);
  modAction('codenames', 'cn_switch', (room, d) => codenames.switchTeam(room, d.playerId));
  modAction('codenames', 'cn_spymaster', (room, d) => codenames.claimSpymaster(room, d.playerId));
  modAction('codenames', 'cn_begin', (room) => codenames.begin(room), true);
  socket.on('cn_clue', (d, cb) => {
    const room = d && rooms[d.code];
    if (!room || !room.round || room.round.game !== 'codenames') return;
    const res = codenames.giveClue(room, d.playerId, d.word, d.number) || {};
    if (cb) cb(res);
    broadcastRoom(d.code);
  });
  modAction('codenames', 'cn_guess', (room, d) => codenames.guess(room, d.playerId, d.idx));
  modAction('codenames', 'cn_pass', (room, d) => codenames.pass(room, d.playerId));
  // Coup
  socket.on('coup_declare', (d, cb) => {
    const room = d && rooms[d.code];
    if (!room || !room.round || room.round.game !== 'coup') return;
    const res = coup.declare(room, d.playerId, d.action, d.target) || {};
    if (cb) cb(res);
    broadcastRoom(d.code);
  });
  modAction('coup', 'coup_respond', (room, d) => coup.respond(room, d.playerId, d.type, d.role));
  modAction('coup', 'coup_lose', (room, d) => coup.chooseLoss(room, d.playerId, d.idx));
  modAction('coup', 'coup_exchange', (room, d) => coup.chooseExchange(room, d.playerId, d.keep));
  // Liar's Dice
  socket.on('ld_bid', (d, cb) => {
    const room = d && rooms[d.code];
    if (!room || !room.round || room.round.game !== 'liarsdice') return;
    const res = liarsdice.bid(room, d.playerId, d.qty, d.face) || {};
    if (cb) cb(res);
    broadcastRoom(d.code);
  });
  // Scattergories. Answers are saved quietly (no broadcast) so typing doesn't redraw everyone's screen.
  socket.on('sc_answer', (d) => {
    const room = d && rooms[d.code];
    if (!room || !room.round || room.round.game !== 'scatter') return;
    scatter.setAnswer(room, d.playerId, d.idx, d.text);
  });
  socket.on('sc_stretch', (d, cb) => {
    const room = d && rooms[d.code];
    if (!room || !room.round || room.round.game !== 'scatter') return;
    const res = scatter.toggleStretch(room, d.playerId, d.idx) || {};
    cb && cb(res);
    scatter.resendPrivate(room, d.playerId);
  });
  modAction('scatter', 'sc_done', (room, d) => { scatter.setAll(room, d.playerId, d.answers); scatter.markDone(room, d.playerId, d.done); });
  modAction('scatter', 'sc_endwrite', (room) => scatter.endWriting(room), true);
  modAction('scatter', 'sc_challenge', (room, d) => scatter.challenge(room, d.playerId, d.author));
  modAction('scatter', 'sc_vote', (room, d) => scatter.vote(room, d.playerId, d.v));
  modAction('scatter', 'sc_closevote', (room) => scatter.closeVote(room), true);
  modAction('scatter', 'sc_nextcat', (room) => scatter.nextCategory(room), true);
  modAction('scatter', 'sc_prevcat', (room) => scatter.prevCategory(room), true);
  modAction('scatter', 'sc_nextround', (room) => scatter.nextRound(room), true);
  modAction('liarsdice', 'ld_liar', (room, d) => liarsdice.callLiar(room, d.playerId));
  modAction('liarsdice', 'ld_next', (room, d, isHost) => { if (isHost || room.round.reveal && room.round.reveal.loserId === d.playerId) liarsdice.nextRound(room); });

  modAction('calledshot', 'cs_call', (room, d) => calledshot.callShot(room, d.playerId, d.option));
  modAction('calledshot', 'cs_bet', (room, d) => calledshot.bet(room, d.playerId, d.choice));
  modAction('calledshot', 'cs_report', (room, d, isHost) => calledshot.report(room, d.playerId, !!d.hit, isHost));
  modAction('calledshot', 'cs_next', (room, d, isHost) => calledshot.next(room, d.playerId, isHost));
  modAction('calledshot', 'cs_force_throw', (room) => calledshot.forceThrow(room), true);
  modAction('calledshot', 'cs_end', (room) => calledshot.endEarly(room), true);

  // ---- Hit the Number ----
  const tgAction = (ev, fn, hostOnly) => socket.on(ev, (d) => {
    const room = d && rooms[d.code];
    if (!room || !room.round || room.round.game !== 'target') return;
    if (hostOnly && room.hostId !== d.playerId) return;
    fn(room, d);
    broadcastRoom(d.code);
  });
  tgAction('tg_advance', (room) => target.advance(room), true);
  tgAction('tg_back', (room) => target.backToPlay(room), true);
  tgAction('tg_vote', (room, d) => target.vote(room, d.playerId, d.targetId));
  tgAction('tg_guess', (room, d) => target.guess(room, d.playerId, d.value));

  // ---- Clue ----
  const clueAction = (ev, fn, hostOnly) => socket.on(ev, (d) => {
    const room = d && rooms[d.code];
    if (!room || !room.round || room.round.game !== 'clue') return;
    if (hostOnly && room.hostId !== d.playerId) return;
    fn(room, d);
    broadcastRoom(d.code);
  });
  clueAction('clue_advance', (room) => clue.advance(room), true);
  clueAction('clue_suggest', (room, d) => clue.suggest(room, d.playerId, d.suspect, d.weapon, d.room));
  clueAction('clue_refute', (room, d) => clue.refute(room, d.playerId, d.card));
  clueAction('clue_end_turn', (room, d) => clue.endTurn(room, d.playerId, false));
  clueAction('clue_skip_turn', (room, d) => clue.endTurn(room, d.playerId, true), true);
  clueAction('clue_accuse', (room, d) => clue.accuse(room, d.playerId, d.suspect, d.weapon, d.room));


  // ---- Off the Map ----
  socket.on('om_advance', ({ code, playerId }) => {
    const room = rooms[code];
    if (!room || room.hostId !== playerId || !room.round || room.round.game !== 'offmap') return;
    offmap.advance(room);
    broadcastRoom(code);
  });

  socket.on('om_request_vote', ({ code, playerId, on }) => {
    const room = rooms[code];
    if (!room || !room.round || room.round.game !== 'offmap') return;
    offmap.requestVote(room, playerId, !!on);
    broadcastRoom(code);
  });

  socket.on('om_cancel_vote', ({ code, playerId }) => {
    const room = rooms[code];
    if (!room || room.hostId !== playerId || !room.round || room.round.game !== 'offmap') return;
    offmap.cancelVote(room);
    broadcastRoom(code);
  });

  socket.on('om_agent_vote', ({ code, playerId, targetId }) => {
    const room = rooms[code];
    if (!room || !room.round || room.round.game !== 'offmap') return;
    offmap.agentVote(room, playerId, targetId);
    broadcastRoom(code);
  });
  socket.on('om_mole_cb', ({ code, playerId, location }) => {
    const room = rooms[code];
    if (!room || !room.round || room.round.game !== 'offmap') return;
    offmap.moleComeback(room, playerId, location);
    broadcastRoom(code);
  });
  socket.on('om_mole_end', ({ code, playerId, end }) => {
    const room = rooms[code];
    if (!room || !room.round || room.round.game !== 'offmap') return;
    offmap.moleEndVote(room, playerId, !!end);
    broadcastRoom(code);
  });
  socket.on('om_mole_vote', ({ code, playerId, suspect, location }) => {
    const room = rooms[code];
    if (!room || !room.round || room.round.game !== 'offmap') return;
    offmap.moleVote(room, playerId, suspect, location);
    broadcastRoom(code);
  });

  socket.on('om_vote', ({ code, playerId, targetId }) => {
    const room = rooms[code];
    if (!room || !room.round || room.round.game !== 'offmap') return;
    offmap.vote(room, playerId, targetId);
    broadcastRoom(code);
  });

  socket.on('om_chaos', ({ code, playerId }) => {
    const room = rooms[code];
    if (!room || !room.round || room.round.game !== 'offmap') return;
    offmap.causeChaos(room, playerId); // no broadcast: nothing is public until it lands
  });

  socket.on('om_guess', ({ code, playerId, location }) => {
    const room = rooms[code];
    if (!room || !room.round || room.round.game !== 'offmap') return;
    offmap.spyGuess(room, playerId, location);
    broadcastRoom(code);
  });

  socket.on('play_again', ({ code, playerId }) => {
    const room = rooms[code];
    if (!room || room.hostId !== playerId) return;
    if (room.round && room.round.timer) clearTimeout(room.round.timer);
    if (moduleOf(room) && moduleOf(room).cleanup) moduleOf(room).cleanup(room);
    room.phase = 'lobby';
    room.round = null;
    broadcastRoom(code);
  });

  socket.on('leave_room', ({ code, playerId }, cb) => {
    const room = rooms[code];
    if (!room) { cb && cb({ ok: true }); return; }
    removePlayer(room, playerId);
    socket.leave(code);
    socket.data.playerId = null;
    socket.data.roomCode = null;
    if (room.players.length === 0) {
      delete rooms[code];
    } else {
      broadcastRoom(code);
    }
    cb && cb({ ok: true });
  });

  socket.on('end_game', ({ code, playerId }) => {
    const room = rooms[code];
    if (!room || room.hostId !== playerId) return;
    io.to(code).emit('room_ended');
    const roomSockets = io.sockets.adapter.rooms.get(code);
    if (roomSockets) {
      roomSockets.forEach(sid => {
        const s = io.sockets.sockets.get(sid);
        if (s) { s.leave(code); s.data.playerId = null; s.data.roomCode = null; }
      });
    }
    if (room.round && room.round.timer) clearTimeout(room.round.timer);
    if (moduleOf(room) && moduleOf(room).cleanup) moduleOf(room).cleanup(room);
    delete rooms[code];
  });

  socket.on('disconnect', () => handleDisconnect(socket));
});

function removePlayer(room, playerId) {
  room.players = room.players.filter(p => p.id !== playerId);
  if (moduleOf(room)) moduleOf(room).onPlayerRemoved(room, playerId);
  if (room.hostId === playerId) {
    room.hostId = room.players.length ? room.players[0].id : null;
  }
}

function handleDisconnect(socket) {
  const code = socket.data.roomCode;
  const playerId = socket.data.playerId;
  if (!code || !rooms[code]) return;
  const room = rooms[code];
  const player = room.players.find(p => p.id === playerId);
  if (player) player.connected = false;
  broadcastRoom(code);
}

function resolveVote(room) {
  const tally = {};
  Object.values(room.round.votes).forEach(t => { if (t) tally[t] = (tally[t] || 0) + 1; });
  let max = 0, winners = [];
  for (const id in tally) {
    if (tally[id] > max) { max = tally[id]; winners = [id]; }
    else if (tally[id] === max) { winners.push(id); }
  }
  if (winners.length !== 1) {
    // tie or no votes -> no elimination
    room.round.eliminatedId = null;
    room.round.winner = computeWinnerAfterElimination(room);
    finalizeResults(room);
    return;
  }
  room.round.eliminatedId = winners[0];
  if (room.round.mrWhiteId === winners[0]) {
    room.round.awaitingMrWhiteGuess = true;
    room.round.phase = 'results';
    return; // wait for mrwhite_guess event
  }
  room.round.winner = computeWinnerAfterElimination(room);
  finalizeResults(room);
}

function computeWinnerAfterElimination(room) {
  const remainingIds = room.orderIdsRemaining || room.round.orderIds.filter(id => id !== room.round.eliminatedId);
  const remainingImposters = room.round.imposterIds.filter(id => remainingIds.includes(id)).length;
  const remainingCivilians = room.round.civilianIds.filter(id => remainingIds.includes(id)).length;
  if (remainingImposters === 0) return 'civilians';
  if (remainingImposters >= remainingCivilians) return 'imposters';
  return null; // game would continue in a multi-round version; v1 ends after one elimination
}

function finalizeResults(room) {
  room.round.phase = 'results';
  const roomPlayers = room.players;
  room.round.publicRoles = roomPlayers.map(p => ({
    id: p.id,
    name: p.name,
    role: room.round.assignments[p.id].role,
    word: room.round.assignments[p.id].role === 'civilian' ? room.round.civWord
        : room.round.assignments[p.id].role === 'imposter' ? room.round.impWord
        : null
  }));
  if (!room.round.winner) room.round.winner = 'undecided';
}

server.listen(PORT, () => console.log(`Server running on port ${PORT}`));
