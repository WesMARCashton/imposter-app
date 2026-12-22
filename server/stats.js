// Leaderboards: every finished game saves one row per signed-in player (guests aren't tracked).
// Rows: game, won, role, points, extra (game-specific facts). Stats are computed from the rows on request.
const express = require('express');
const crypto = require('crypto');
const auth = require('./auth');

const GAME_NAMES = {
  undercover: 'Undercover', offmap: 'The Weasel', clue: 'Clue', werewolf: 'Werewolf', codenames: 'Codenames',
  coup: 'Coup', liarsdice: "Liar's Dice", scatter: 'Scattergories', lying: 'Lying C*nt', sketchy: 'Sketchy', target: 'Hit the Number', calledshot: 'Called Shot'
};

// Public player id for stats links (never expose emails to other players)
const pidOf = (email) => email ? crypto.createHash('sha256').update('shenanigans:' + String(email).toLowerCase()).digest('hex').slice(0, 16) : null;

let ready = Promise.resolve();
function init() {
  const pool = auth.pool();
  if (!pool) return ready;
  ready = pool.query(`
    CREATE TABLE IF NOT EXISTS game_results (
      id BIGSERIAL PRIMARY KEY,
      email TEXT NOT NULL,
      game TEXT NOT NULL,
      game_key TEXT NOT NULL,
      won BOOLEAN NOT NULL,
      role TEXT,
      points INTEGER,
      extra JSONB DEFAULT '{}'::jsonb,
      played_at TIMESTAMPTZ DEFAULT now()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS game_results_once ON game_results (game_key, email);
    CREATE INDEX IF NOT EXISTS game_results_email ON game_results (email);
  `).then(() => console.log('[stats] ready')).catch(e => console.error('[stats] init failed', e.message));
  return ready;
}

const topIds = (scores) => { const max = Math.max(...Object.values(scores)); return Object.keys(scores).filter(id => scores[id] === max); };

// What each player got out of a finished game: [{ id, won, role, points, extra }]
function outcomes(room) {
  const r = room.round;
  const game = r.game || 'undercover';
  const ids = room.players.map(p => p.id).filter(id => r.names ? r.names[id] !== undefined : true);
  switch (game) {
    case 'undercover': {
      if (!r.winner || r.winner === 'undecided') return [];
      return ids.filter(id => r.assignments && r.assignments[id]).map(id => {
        const role = r.assignments[id].role; // civilian | imposter | mrwhite
        const won = (r.winner === 'civilians' && role === 'civilian') || (r.winner === 'imposters' && role === 'imposter') || (r.winner === 'mrwhite' && role === 'mrwhite');
        return { id, won, role, extra: { votedOut: r.eliminatedId === id } };
      });
    }
    case 'offmap': {
      const res = r.result; if (!res) return [];
      if (r.mode === 'mole') {
        const top = topIds(r.points);
        return ids.filter(id => r.points[id] !== undefined).map(id => ({
          id, won: top.includes(id), role: r.moles.includes(id) ? 'mole' : 'detective', points: r.points[id],
          extra: { mode: 'mole', survived: r.alive.includes(id), rightVotes: r.rightVotes[id] || 0, rightLocation: r.lastGuess[id] === r.weaselLocation, comebacks: (r.comebacks || []).filter(c => c.id === id).length }
        }));
      }
      return ids.map(id => {
        const weasel = id === r.spyId;
        const agent = id === r.agentId;
        const ar = r.agentResult || {};
        const won = (weasel || agent) ? res.winner === 'spy' : res.winner === 'crew';
        const extra = {
          votedRight: !weasel && r.votes && r.votes[id] ? r.votes[id] === r.spyId : null,
          caught: weasel ? r.accusedId === r.spyId : null,
          stole: weasel ? ['spy_called_it', 'caught_but_guessed'].includes(res.reason) : null,
          decoy: !!r.decoy, chaos: r.chaosCount || 0,
          agentGame: !!r.agentId,
          agentCaught: agent ? !!ar.caught : undefined,
          spottedAgent: r.agentId && !weasel && !agent ? (ar.spotted || []).includes(id) : undefined
        };
        return { id, won, role: weasel ? 'weasel' : agent ? 'agent' : 'crew', extra };
      });
    }
    case 'werewolf': {
      const res = r.result; if (!res) return [];
      return ids.filter(id => r.roles[id]).map(id => {
        const role = r.roles[id];
        const wolf = role === 'wolf';
        const won = wolf ? res.winner === 'wolves' : res.winner === 'village';
        const sw = r.priestSwap || {};
        const ac = r.alphaConvert && !r.alphaConvert.saved ? r.alphaConvert.id : null;
        return { id, won, role, extra: { survived: r.alive.includes(id), converted: sw.priestId === id, cured: sw.wolfId === id, alpha: r.alphaId === id, alphaUsed: r.alphaId === id && !!r.alphaUsed, bitten: ac === id } };
      });
    }
    case 'sketchy': {
      const res = r.result; if (!res) return [];
      return ids.filter(id => r.colors[id]).map(id => {
        const fake = id === r.fake;
        return { id, won: fake ? res.winner === 'fake' : res.winner === 'artists', role: fake ? 'fake' : 'artist', extra: { caught: fake ? res.voted === id : undefined, guessedRight: fake ? res.reason === 'guess_right' : undefined, votedFake: !fake && (r.votes || {})[id] === r.fake } };
      });
    }
    case 'lying': {
      if (!r.winner) return [];
      return ids.map(id => {
        const striped = id === r.striped;
        return { id, won: striped ? r.winner === 'striped' : r.winner === 'village', role: striped ? 'striped' : 'plain', extra: { survived: r.alive.includes(id) } };
      });
    }
    case 'target': {
      const res = r.result; if (!res) return [];
      return ids.map(id => {
        const imp = r.imposterIds.includes(id);
        return { id, won: imp ? res.winner === 'imposter' : res.winner === 'crew', role: imp ? 'imposter' : 'crew', extra: {} };
      });
    }
    case 'codenames': {
      const res = r.result; if (!res) return [];
      return ids.map(id => {
        const team = r.teams.red.includes(id) ? 'red' : r.teams.blue.includes(id) ? 'blue' : null;
        if (!team) return null;
        const spy = r.teams.spymaster.red === id || r.teams.spymaster.blue === id;
        return { id, won: team === res.winner, role: spy ? 'spymaster' : 'operative', extra: { team } };
      }).filter(Boolean);
    }
    case 'clue': {
      const res = r.result; if (!res) return [];
      return ids.map(id => ({ id, won: res.winnerId === id, role: 'detective', extra: { knockedOut: (r.eliminated || []).includes(id) } }));
    }
    case 'coup': {
      const res = r.result; if (!res) return [];
      return ids.map(id => ({ id, won: res.winnerId === id, role: 'player', extra: {} }));
    }
    case 'liarsdice': {
      const res = r.result; if (!res) return [];
      return ids.map(id => ({ id, won: !!res.winner && r.names[id] === res.winner, role: 'player', extra: {} }));
    }
    case 'scatter': {
      if (!r.totals) return [];
      const scores = Object.fromEntries(ids.filter(id => r.totals[id] !== undefined).map(id => [id, r.totals[id]]));
      if (!Object.keys(scores).length) return [];
      const top = topIds(scores);
      return Object.keys(scores).map(id => ({ id, won: top.includes(id), role: 'player', points: scores[id], extra: {} }));
    }
    case 'calledshot': {
      if (!r.scores) return [];
      const scores = Object.fromEntries(ids.filter(id => r.scores[id] !== undefined).map(id => [id, r.scores[id]]));
      if (!Object.keys(scores).length) return [];
      const top = topIds(scores);
      return Object.keys(scores).map(id => ({ id, won: top.includes(id), role: 'player', points: scores[id], extra: {} }));
    }
    default: return [];
  }
}

// Called after every broadcast; saves each finished game once.
async function maybeRecord(room) {
  const r = room.round;
  const pool = auth.pool();
  if (!pool || !r || r.phase !== 'results' || r._statsSaved) return;
  r._statsSaved = true;
  try {
    const game = r.game || 'undercover';
    const key = room.code + ':' + Date.now();
    const rows = outcomes(room).map(o => ({ ...o, email: (room.players.find(p => p.id === o.id) || {}).email })).filter(o => o.email);
    for (const o of rows) {
      await pool.query(
        'INSERT INTO game_results (email, game, game_key, won, role, points, extra) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING',
        [o.email, game, key, !!o.won, o.role || null, Number.isFinite(o.points) ? o.points : null, o.extra || {}]);
    }
    if (rows.length) console.log(`[stats] saved ${game} for ${rows.length} signed-in player(s)`);
  } catch (e) { console.error('[stats] save failed', e.message); }
}

// ---------- computing stats ----------
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);

function streaks(rows) { // rows oldest -> newest
  let best = 0, cur = 0;
  rows.forEach(x => { cur = x.won ? cur + 1 : 0; best = Math.max(best, cur); });
  return { current: cur, best };
}

function gameStats(game, rows) {
  const g = rows.length, w = rows.filter(x => x.won).length;
  const s = { games: g, wins: w, winPct: pct(w, g) };
  const by = (role) => rows.filter(x => x.role === role);
  const wins = (list) => list.filter(x => x.won).length;
  const pts = rows.map(x => x.points).filter(x => x !== null && x !== undefined);
  if (pts.length) { s.points = pts.reduce((a, b) => a + b, 0); s.avgPoints = Math.round((10 * s.points) / pts.length) / 10; s.bestGame = Math.max(...pts); }
  if (game === 'offmap') {
    const we = by('weasel'), cr = by('crew');
    const votes = cr.filter(x => x.extra && x.extra.votedRight !== null && x.extra.votedRight !== undefined);
    Object.assign(s, {
      asWeasel: we.length, weaselWins: wins(we), weaselWinPct: pct(wins(we), we.length),
      crewGames: cr.length, crewWins: wins(cr),
      caught: we.filter(x => x.extra && x.extra.caught).length,
      steals: we.filter(x => x.extra && x.extra.stole).length,
      correctVotes: votes.filter(x => x.extra.votedRight).length, votesCast: votes.length,
      detectivePct: pct(votes.filter(x => x.extra.votedRight).length, votes.length)
    });
    const ag = by('agent');
    if (ag.length || rows.some(x => x.extra && x.extra.agentGame)) Object.assign(s, {
      asAgent: ag.length, agentWins: wins(ag), agentCaught: ag.filter(x => x.extra && x.extra.agentCaught).length,
      spottedAgent: rows.filter(x => x.extra && x.extra.spottedAgent).length
    });
    const mo = by('mole'), de = by('detective');
    if (mo.length || de.length) Object.assign(s, {
      moleGames: mo.length + de.length, asMole: mo.length, moleTopScores: wins(mo),
      molesCaught: de.reduce((n, x) => n + ((x.extra && x.extra.rightVotes) || 0), 0),
      locationsNailed: de.filter(x => x.extra && x.extra.rightLocation).length
    });
  } else if (game === 'werewolf') {
    const wo = by('wolf');
    Object.assign(s, {
      asWolf: wo.length, wolfWins: wins(wo), wolfWinPct: pct(wins(wo), wo.length),
      villageGames: g - wo.length, villageWins: w - wins(wo),
      survived: rows.filter(x => x.extra && x.extra.survived).length, survivalPct: pct(rows.filter(x => x.extra && x.extra.survived).length, g),
      asSeer: by('seer').length, asDoctor: by('doctor').length,
      priestTurned: rows.filter(x => x.extra && x.extra.converted).length,
      asAlpha: rows.filter(x => x.extra && x.extra.alpha).length, alphaWins: rows.filter(x => x.extra && x.extra.alpha && x.won).length,
      bittenByAlpha: rows.filter(x => x.extra && x.extra.bitten).length
    });
  } else if (game === 'sketchy') {
    const fk = by('fake');
    Object.assign(s, { asFake: fk.length, fakeWins: wins(fk), fakeWinPct: pct(wins(fk), fk.length), fakeCaught: fk.filter(x => x.extra && x.extra.caught).length, fakeSteals: fk.filter(x => x.extra && x.extra.guessedRight).length, spottedFake: rows.filter(x => x.extra && x.extra.votedFake).length });
  } else if (game === 'lying') {
    const st = by('striped');
    Object.assign(s, { asStriped: st.length, stripedWins: wins(st), stripedWinPct: pct(wins(st), st.length), survived: rows.filter(x => x.extra && x.extra.survived).length });
  } else if (game === 'undercover') {
    const im = by('imposter'), mw = by('mrwhite');
    Object.assign(s, { asImposter: im.length, imposterWins: wins(im), asMrWhite: mw.length, mrWhiteWins: wins(mw), votedOut: rows.filter(x => x.extra && x.extra.votedOut).length });
  } else if (game === 'target') {
    const im = by('imposter');
    Object.assign(s, { asImposter: im.length, imposterWins: wins(im), imposterWinPct: pct(wins(im), im.length) });
  } else if (game === 'codenames') {
    const sm = by('spymaster');
    Object.assign(s, { asSpymaster: sm.length, spymasterWins: wins(sm) });
  } else if (game === 'clue') {
    Object.assign(s, { knockedOut: rows.filter(x => x.extra && x.extra.knockedOut).length });
  }
  return s;
}

function overallStats(rows) {
  const g = rows.length, w = rows.filter(x => x.won).length;
  const per = {};
  rows.forEach(x => { (per[x.game] = per[x.game] || []).push(x); });
  const played = Object.entries(per).sort((a, b) => b[1].length - a[1].length);
  const best = Object.entries(per).filter(([, l]) => l.length >= 3).map(([k, l]) => [k, pct(l.filter(x => x.won).length, l.length)]).sort((a, b) => b[1] - a[1]);
  return {
    games: g, wins: w, winPct: pct(w, g), streak: streaks(rows),
    favourite: played.length ? GAME_NAMES[played[0][0]] : null,
    bestGame: best.length ? { game: GAME_NAMES[best[0][0]], winPct: best[0][1] } : null,
    gamesPlayed: Object.keys(per).length
  };
}

async function loadRows(where, params) {
  const { rows } = await auth.pool().query(
    `SELECT r.email, r.game, r.won, r.role, r.points, r.extra, r.played_at, p.display_name
     FROM game_results r JOIN players p ON p.email = r.email ${where} ORDER BY r.played_at ASC`, params);
  return rows;
}

function router() {
  const r = express.Router();
  r.get('/api/leaderboard', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!auth.pool()) return res.json({ players: [], games: GAME_NAMES });
    const game = GAME_NAMES[req.query.game] ? req.query.game : 'all';
    const month = req.query.period === 'month';
    const conds = []; const params = [];
    if (game !== 'all') { params.push(game); conds.push(`r.game = $${params.length}`); }
    if (month) conds.push(`r.played_at >= date_trunc('month', now() AT TIME ZONE 'America/Toronto') AT TIME ZONE 'America/Toronto'`);
    try {
      const rows = await loadRows(conds.length ? 'WHERE ' + conds.join(' AND ') : '', params);
      const byPlayer = {};
      rows.forEach(x => { (byPlayer[x.email] = byPlayer[x.email] || { name: x.display_name, rows: [] }).rows.push(x); });
      const me = await auth.userFromCookie(req.headers.cookie);
      const players = Object.entries(byPlayer).map(([email, p]) => ({
        name: p.name, pid: pidOf(email), me: !!(me && me.email === email),
        stats: game === 'all' ? overallStats(p.rows) : gameStats(game, p.rows)
      })).sort((a, b) => (b.stats.wins - a.stats.wins) || (b.stats.winPct - a.stats.winPct) || (b.stats.games - a.stats.games));
      res.json({ game, period: month ? 'month' : 'all', players, games: GAME_NAMES });
    } catch (e) { console.error('[stats] leaderboard failed', e.message); res.status(500).json({ error: 'Couldn\u2019t load the leaderboard' }); }
  });

  async function personalStats(email) {
    const rows = await loadRows('WHERE r.email = $1', [email]);
    const per = {};
    rows.forEach(x => { (per[x.game] = per[x.game] || []).push(x); });
    return {
      overall: overallStats(rows),
      games: Object.entries(per).map(([g, l]) => ({ game: g, name: GAME_NAMES[g], stats: gameStats(g, l) })).sort((a, b) => b.stats.games - a.stats.games),
      recent: rows.slice(-8).reverse().map(x => ({ game: GAME_NAMES[x.game], won: x.won, role: x.role, points: x.points, at: x.played_at }))
    };
  }

  // Anyone's stats by their public id (from the leaderboard or a room's player list)
  r.get('/api/stats/player/:pid', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!auth.pool()) return res.status(404).json({ error: 'No stats yet' });
    try {
      const { rows } = await auth.pool().query('SELECT email, display_name FROM players');
      const p = rows.find(x => pidOf(x.email) === req.params.pid);
      if (!p) return res.status(404).json({ error: 'Player not found' });
      res.json({ name: p.display_name, ...(await personalStats(p.email)) });
    } catch (e) { console.error('[stats] player failed', e.message); res.status(500).json({ error: 'Couldn\u2019t load stats' }); }
  });

  r.get('/api/me/stats', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const u = await auth.userFromCookie(req.headers.cookie);
    if (!u) return res.status(401).json({ error: 'Not signed in' });
    try {
      const rows = await loadRows('WHERE r.email = $1', [u.email]);
      const per = {};
      rows.forEach(x => { (per[x.game] = per[x.game] || []).push(x); });
      res.json({
        overall: overallStats(rows),
        games: Object.entries(per).map(([g, l]) => ({ game: g, name: GAME_NAMES[g], stats: gameStats(g, l) })).sort((a, b) => b.stats.games - a.stats.games),
        recent: rows.slice(-8).reverse().map(x => ({ game: GAME_NAMES[x.game], won: x.won, role: x.role, points: x.points, at: x.played_at }))
      });
    } catch (e) { console.error('[stats] me failed', e.message); res.status(500).json({ error: 'Couldn\u2019t load your stats' }); }
  });
  return r;
}

module.exports = { init, router, maybeRecord, pidOf, outcomes, gameStats, overallStats, GAME_NAMES };
