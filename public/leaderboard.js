// Leaderboards + personal stats (signed-in players only are tracked).
(function () {
  const A = window.App;
  const { el } = A;
  const L = A.state.lb = { game: 'all', period: 'all', data: null, loading: false, err: '', mine: null };

  const GAME_ORDER = ['all', 'offmap', 'werewolf', 'lying', 'scatter', 'undercover', 'codenames', 'coup', 'liarsdice', 'clue', 'target', 'calledshot'];
  const SHORT = { all: 'Overall', offmap: 'Weasel', werewolf: 'Werewolf', lying: 'Lying C*nt', scatter: 'Scatter', undercover: 'Undercover', codenames: 'Codenames', coup: 'Coup', liarsdice: 'Liar\u2019s Dice', clue: 'Clue', target: 'Hit #', calledshot: 'Called Shot' };

  // One-line highlight per game for the leaderboard rows
  function highlight(game, s) {
    switch (game) {
      case 'all': return [s.favourite ? `fav: ${s.favourite}` : null, `best streak ${s.streak.best}`, s.streak.current > 1 ? `\ud83d\udd25 ${s.streak.current} in a row` : null];
      case 'offmap': return [`Weasel ${s.weaselWins}/${s.asWeasel}`, `${s.steals} steal${s.steals === 1 ? '' : 's'}`, `detective ${s.detectivePct}%`];
      case 'werewolf': return [`Wolf ${s.wolfWins}/${s.asWolf}`, `survived ${s.survivalPct}%`];
      case 'sketchy': return [`Fake ${s.fakeWins}/${s.asFake}`, `spotted the Fake ${s.spottedFake}`];
      case 'lying': return [`Striped ${s.stripedWins}/${s.asStriped}`, `survived ${s.survived}`];
      case 'undercover': return [`Imposter ${s.imposterWins}/${s.asImposter}`, s.asMrWhite ? `Mr. White ${s.mrWhiteWins}/${s.asMrWhite}` : null];
      case 'target': return [`Imposter ${s.imposterWins}/${s.asImposter}`];
      case 'codenames': return [`Spymaster ${s.spymasterWins}/${s.asSpymaster}`];
      case 'scatter': case 'calledshot': return [`${s.points || 0} pts`, `avg ${s.avgPoints || 0}`, `best ${s.bestGame || 0}`];
      case 'clue': return [`knocked out ${s.knockedOut}`];
      default: return [];
    }
  }

  // Full breakdown for the personal stats page
  function details(game, s) {
    const rows = [['Games', s.games], ['Wins', `${s.wins} (${s.winPct}%)`]];
    const add = (k, v) => { if (v !== undefined && v !== null) rows.push([k, v]); };
    if (s.points !== undefined) { add('Total points', s.points); add('Average', s.avgPoints); add('Best game', s.bestGame); }
    if (game === 'offmap') {
      add('Times as the Weasel', s.asWeasel); add('Weasel wins', `${s.weaselWins} (${s.weaselWinPct}%)`); add('Caught', s.caught); add('Stole the win with a guess', s.steals);
      add('Crew wins', `${s.crewWins}/${s.crewGames}`); add('Voted for the right Weasel', `${s.correctVotes}/${s.votesCast} (${s.detectivePct}%)`);
      if (s.asAgent !== undefined) { add('Times as Double Agent', s.asAgent); add('Double Agent wins', s.agentWins); add('Double Agent caught', s.agentCaught); add('Spotted the Double Agent', s.spottedAgent); }
      if (s.moleGames) { add('Weasel Pack games', s.moleGames); add('Times in the pack', s.asMole); add('Votes on real Weasels', s.molesCaught); add('Guessed the Weasels\u2019 location', s.locationsNailed); }
    } else if (game === 'werewolf') {
      add('Times as a wolf', s.asWolf); add('Wolf wins', `${s.wolfWins} (${s.wolfWinPct}%)`); add('Village wins', `${s.villageWins}/${s.villageGames}`);
      add('Survived to the end', `${s.survived} (${s.survivalPct}%)`); add('Seer / Doctor', `${s.asSeer} / ${s.asDoctor}`); if (s.priestTurned) add('Priest turned wolf', s.priestTurned); if (s.asAlpha) add('Alpha Wolf wins', `${s.alphaWins}/${s.asAlpha}`); if (s.bittenByAlpha) add('Turned by the Alpha', s.bittenByAlpha);
    } else if (game === 'sketchy') {
      add('Times as the Fake', s.asFake); add('Fake wins', `${s.fakeWins} (${s.fakeWinPct}%)`); add('Caught', s.fakeCaught); add('Caught but guessed the word', s.fakeSteals); add('Voted for the real Fake', s.spottedFake);
    } else if (game === 'lying') {
      add('Had the striped ball', s.asStriped); add('Striped wins', `${s.stripedWins} (${s.stripedWinPct}%)`); add('Survived', s.survived);
    } else if (game === 'undercover') {
      add('Times as imposter', s.asImposter); add('Imposter wins', s.imposterWins); if (s.asMrWhite) add('Mr. White wins', `${s.mrWhiteWins}/${s.asMrWhite}`); add('Voted out', s.votedOut);
    } else if (game === 'target') {
      add('Times as imposter', s.asImposter); add('Imposter wins', `${s.imposterWins} (${s.imposterWinPct}%)`);
    } else if (game === 'codenames') {
      add('Times as spymaster', s.asSpymaster); add('Spymaster wins', s.spymasterWins);
    } else if (game === 'clue') {
      add('Knocked out by a wrong accusation', s.knockedOut);
    }
    return rows;
  }

  function load() {
    L.loading = true; L.err = '';
    fetch(`/api/leaderboard?game=${L.game}&period=${L.period}`, { cache: 'no-store' }).then(r => r.json()).then(d => {
      L.loading = false;
      if (d.error) L.err = d.error; else L.data = d;
      if (A.state.view === 'leaderboard') A.render();
    }).catch(() => { L.loading = false; L.err = 'Couldn\u2019t load the leaderboard.'; if (A.state.view === 'leaderboard') A.render(); });
  }

  A.openLeaderboard = function () { A.state.view = 'leaderboard'; L.data = null; load(); A.render(); };

  A.VIEWS.leaderboard = function () {
    const tabs = el('div', { class: 'lb-tabs' });
    GAME_ORDER.forEach(g => tabs.appendChild(el('button', { class: 'lb-tab' + (L.game === g ? ' active' : ''), text: SHORT[g], onclick: () => { L.game = g; L.data = null; load(); A.render(); } })));
    const period = el('div', { class: 'diff-tabs' });
    [['all', 'All time'], ['month', 'This month']].forEach(([k, t]) => period.appendChild(el('button', { class: L.period === k ? 'active' : '', text: t, onclick: () => { L.period = k; L.data = null; load(); A.render(); } })));
    const list = el('div', { class: 'lb-list' });
    if (L.err) list.appendChild(el('p', { class: 'error-text', text: L.err }));
    else if (!L.data) list.appendChild(el('p', { class: 'center-note', text: 'Loading\u2026' }));
    else if (!L.data.players.length) list.appendChild(el('p', { class: 'center-note', text: 'No games saved yet. Sign in with Google before playing and your results show up here.' }));
    else L.data.players.forEach((p, i) => {
      const s = p.stats;
      list.appendChild(el('div', { class: 'lb-row' + (p.me ? ' me' : '') + (i === 0 ? ' first' : '') }, [
        el('div', { class: 'lb-rank', text: i === 0 ? '\ud83e\udd47' : i === 1 ? '\ud83e\udd48' : i === 2 ? '\ud83e\udd49' : String(i + 1) }),
        el('div', { class: 'lb-main' }, [
          el('div', { class: 'lb-name', text: p.name + (p.me ? ' (you)' : '') }),
          el('div', { class: 'lb-sub', text: highlight(L.data.game, s).filter(Boolean).join(' \u00b7 ') })
        ]),
        el('div', { class: 'lb-score' }, [el('div', { class: 'lb-wins', text: s.wins + 'W' }), el('div', { class: 'lb-pct', text: `${s.winPct}% of ${s.games}` })])
      ]));
    });
    A.root.appendChild(el('div', { class: 'screen' }, [
      A.brand(),
      el('h2', { text: '\ud83c\udfc6 Leaderboard' }),
      tabs, period, list,
      el('p', { class: 'center-note', text: 'Only games played while signed in count.' }),
      el('div', { class: 'stack top' }, [
        A.state.me ? el('button', { class: 'secondary', text: 'My stats', onclick: () => { A.state.view = 'profile'; A.render(); } }) : null,
        el('button', { class: 'ghost', text: 'Back', onclick: () => { A.state.view = 'home'; A.render(); } })
      ])
    ]));
  };

  // Renders a stats payload ({ overall, games, recent }) into a box
  function renderStats(box, d, whose) {
    box.innerHTML = '';
    if (d.error) { box.appendChild(el('p', { class: 'error-text', text: d.error })); return; }
    const o = d.overall;
    if (!o.games) { box.appendChild(el('p', { class: 'center-note', text: whose === 'me' ? 'No games saved yet. Play while signed in and they\u2019ll show up here.' : 'No games saved yet.' })); return; }
    box.appendChild(el('div', { class: 'ms-overall' }, [
      el('div', {}, [el('div', { class: 'ms-big', text: o.wins }), el('div', { class: 'sub', text: 'wins' })]),
      el('div', {}, [el('div', { class: 'ms-big', text: o.winPct + '%' }), el('div', { class: 'sub', text: `of ${o.games} games` })]),
      el('div', {}, [el('div', { class: 'ms-big', text: o.streak.current }), el('div', { class: 'sub', text: `streak (best ${o.streak.best})` })])
    ]));
    const facts = [o.favourite ? `Most played: ${o.favourite}` : null, o.bestGame ? `Best game: ${o.bestGame.game} (${o.bestGame.winPct}% wins)` : null].filter(Boolean);
    if (facts.length) box.appendChild(el('p', { class: 'center-note', text: facts.join(' \u00b7 ') }));
    d.games.forEach((g, i) => {
      const card = el('details', { class: 'ms-game' });
      if (i === 0) card.open = true;
      card.appendChild(el('summary', {}, [el('span', { text: g.name }), el('span', { class: 'ms-sum', text: `${g.stats.wins}W \u00b7 ${g.stats.games} played` })]));
      details(g.game, g.stats).forEach(([k, v]) => card.appendChild(el('div', { class: 'ms-row' }, [el('span', { text: k }), el('span', { text: String(v) })])));
      box.appendChild(card);
    });
    if (d.recent.length) {
      box.appendChild(el('div', { class: 'label-sm', style: 'margin-top:12px', text: 'Recent games' }));
      d.recent.forEach(x => box.appendChild(el('div', { class: 'ms-row' }, [el('span', { text: x.game + (x.role && !['player', 'crew', 'civilian', 'plain', 'villager', 'detective', 'operative'].includes(x.role) ? ` (${x.role === 'mole' ? 'Weasel Pack' : x.role})` : '') }), el('span', { class: x.won ? 'ms-win' : 'ms-loss', text: x.won ? 'Won' : 'Lost' })])));
    }
  }

  // Personal stats block for the profile screen
  A.myStatsBlock = function () {
    const box = el('div', { class: 'my-stats' }, [el('p', { class: 'center-note', text: 'Loading your stats\u2026' })]);
    fetch('/api/me/stats', { cache: 'no-store' }).then(r => r.json()).then(d => renderStats(box, d, 'me'))
      .catch(() => { box.innerHTML = ''; box.appendChild(el('p', { class: 'error-text', text: 'Couldn\u2019t load your stats.' })); });
    return box;
  };

  // ---------- Pop-up (works anywhere, including mid-game) ----------
  let overlay = null;
  function closeOverlay() { if (overlay) { overlay.remove(); overlay = null; } }
  function openOverlay() {
    closeOverlay();
    overlay = el('div', { class: 'peek-overlay stats-overlay', onclick: (e) => { if (e.target === overlay) closeOverlay(); } });
    const modal = el('div', { class: 'stats-modal' });
    overlay.appendChild(modal);
    document.body.appendChild(overlay);
    return modal;
  }

  function drawBoard(modal) {
    modal.innerHTML = '';
    const tabs = el('div', { class: 'lb-tabs' });
    GAME_ORDER.forEach(g => tabs.appendChild(el('button', { class: 'lb-tab' + (L.game === g ? ' active' : ''), text: SHORT[g], onclick: () => { L.game = g; loadBoard(modal); } })));
    const period = el('div', { class: 'diff-tabs' });
    [['all', 'All time'], ['month', 'This month']].forEach(([k, t]) => period.appendChild(el('button', { class: L.period === k ? 'active' : '', text: t, onclick: () => { L.period = k; loadBoard(modal); } })));
    const list = el('div', { class: 'lb-list' });
    if (L.err) list.appendChild(el('p', { class: 'error-text', text: L.err }));
    else if (!L.data) list.appendChild(el('p', { class: 'center-note', text: 'Loading\u2026' }));
    else if (!L.data.players.length) list.appendChild(el('p', { class: 'center-note', text: 'No games saved yet. Sign in with Google before playing and your results show up here.' }));
    else L.data.players.forEach((p, i) => {
      const s = p.stats;
      list.appendChild(el('button', { class: 'lb-row' + (p.me ? ' me' : '') + (i === 0 ? ' first' : ''), onclick: () => A.openPlayerStats(p.pid, p.name, true) }, [
        el('div', { class: 'lb-rank', text: i === 0 ? '\ud83e\udd47' : i === 1 ? '\ud83e\udd48' : i === 2 ? '\ud83e\udd49' : String(i + 1) }),
        el('div', { class: 'lb-main' }, [
          el('div', { class: 'lb-name', text: p.name + (p.me ? ' (you)' : '') }),
          el('div', { class: 'lb-sub', text: highlight(L.data.game, s).filter(Boolean).join(' \u00b7 ') })
        ]),
        el('div', { class: 'lb-score' }, [el('div', { class: 'lb-wins', text: s.wins + 'W' }), el('div', { class: 'lb-pct', text: `${s.winPct}% of ${s.games}` })])
      ]));
    });
    modal.append(
      el('div', { class: 'stats-head' }, [el('h2', { text: '\ud83c\udfc6 Leaderboard' }), el('button', { class: 'leave-btn', text: 'Close', onclick: closeOverlay })]),
      tabs, period, list,
      el('p', { class: 'center-note', text: 'Tap a name to see their stats. Only games played while signed in count.' })
    );
  }
  function loadBoard(modal) {
    L.data = null; L.err = ''; drawBoard(modal);
    fetch(`/api/leaderboard?game=${L.game}&period=${L.period}`, { cache: 'no-store' }).then(r => r.json())
      .then(d => { if (d.error) L.err = d.error; else L.data = d; if (overlay && overlay.contains(modal)) drawBoard(modal); })
      .catch(() => { L.err = 'Couldn\u2019t load the leaderboard.'; if (overlay && overlay.contains(modal)) drawBoard(modal); });
  }

  A.openLeaderboard = function () { const modal = openOverlay(); loadBoard(modal); };

  A.openPlayerStats = function (pid, name, fromBoard) {
    const modal = overlay && fromBoard ? overlay.firstChild : openOverlay();
    modal.innerHTML = '';
    const box = el('div', { class: 'my-stats' }, [el('p', { class: 'center-note', text: 'Loading\u2026' })]);
    modal.append(
      el('div', { class: 'stats-head' }, [
        fromBoard ? el('button', { class: 'leave-btn', text: '\u2190 Back', onclick: () => drawBoard(modal) }) : null,
        el('h2', { text: name }),
        el('button', { class: 'leave-btn', text: 'Close', onclick: closeOverlay })
      ]),
      box
    );
    fetch('/api/stats/player/' + encodeURIComponent(pid), { cache: 'no-store' }).then(r => r.json()).then(d => renderStats(box, d, 'them'))
      .catch(() => { box.innerHTML = ''; box.appendChild(el('p', { class: 'error-text', text: 'Couldn\u2019t load stats.' })); });
  };
})();
