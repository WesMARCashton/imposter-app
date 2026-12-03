// Scattergories (debate edition) — client.
(function () {
  const A = window.App;
  const { el, socket } = A;
  const S = A.state.sc = { round: 0, answers: [], stretch: [], skew: 0, err: '', lastPhase: '', lastChallenge: '' };
  const emit = (ev, extra, cb) => socket.emit(ev, Object.assign({ code: A.state.code, playerId: A.state.playerId }, extra || {}), cb);
  const note = (text) => el('p', { class: 'center-note', text });
  const buzz = (ms) => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* ignore */ } };
  const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const sendTimers = {};

  // New round: clear local answers (runs at draw time, before any screen is built)
  function syncRound(r) { if (r.roundNum !== S.round) { S.round = r.roundNum; S.answers = Array(r.cats.length).fill(''); S.stretch = []; S.err = ''; } }

  const round = () => { const room = A.state.room; const r = room && room.round; return r && r.game === 'scatter' ? r : null; };

  socket.on('sc_you', (me) => {
    if (me.roundNum !== S.round) { S.round = me.roundNum; S.answers = me.answers.slice(); }
    else {
      // Keep what's on screen, but fill gaps from the server (e.g. after a reload)
      me.answers.forEach((t, i) => { if (!S.answers[i]) S.answers[i] = t; });
    }
    S.stretch = me.stretch.slice();
    if (A.state.view === 'scatter') A.render();
  });

  socket.on('room_update', (room) => {
    const r = room && room.round;
    if (!r || r.game !== 'scatter') return;
    if (r.serverNow) S.skew = r.serverNow - Date.now();
    if (r.phase !== S.lastPhase) { if (S.lastPhase === 'writing' && r.phase === 'review') buzz([120, 60, 120]); S.lastPhase = r.phase; }
    const c = r.review && r.review.challenge;
    const ck = c ? r.review.ci + ':' + c.authorId : '';
    if (ck && ck !== S.lastChallenge) buzz(c.authorId === A.state.playerId ? [200, 80, 200] : 80);
    S.lastChallenge = ck;
  });

  setInterval(() => {
    const n = document.getElementById('sc-timer'); const r = round();
    if (n && r && r.endsAt) {
      const left = r.endsAt - (Date.now() + S.skew);
      n.textContent = '⏳ ' + fmt(left);
      n.classList.toggle('low', left < 20000);
    }
  }, 500);

  function queueSend(i) {
    clearTimeout(sendTimers[i]);
    sendTimers[i] = setTimeout(() => emit('sc_answer', { idx: i, text: S.answers[i] || '' }), 300);
  }

  function statusLine(r, ctx) {
    const done = r.players.filter(p => p.done).length;
    const meDone = r.players.some(p => p.id === ctx.me && p.done);
    return `${done}/${r.players.length} done${meDone ? ' · you’re marked done' : ''}`;
  }

  const PHASES = {};

  PHASES.writing = (room, r, ctx) => {
    const meDone = r.players.some(p => p.id === ctx.me && p.done);
    const list = el('div', { class: 'sc-list' });
    r.cats.forEach((cat, i) => {
      const isStretch = S.stretch.includes(i);
      const input = el('input', { type: 'text', id: 'sc-a-' + i, class: 'sc-input', maxlength: '40', placeholder: r.letter + '…', autocomplete: 'off', autocapitalize: 'words', spellcheck: 'false' });
      input.value = S.answers[i] || '';
      input.addEventListener('input', () => { S.answers[i] = input.value; queueSend(i); });
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const nx = document.getElementById('sc-a-' + (i + 1)); if (nx) nx.focus(); else input.blur(); } });
      const st = el('button', {
        class: 'sc-stretch' + (isStretch ? ' on' : ''), id: 'sc-s-' + i, title: 'Stretch',
        text: '🎲',
        onclick: () => emit('sc_stretch', { idx: i }, (res) => { S.err = res && res.error ? res.error : ''; const e2 = document.getElementById('sc-err'); if (e2) e2.textContent = S.err; })
      });
      list.appendChild(el('div', { class: 'sc-row' }, [
        el('div', { class: 'sc-cat' }, [el('span', { class: 'sc-num', text: (i + 1) + '.' }), el('span', { text: cat })]),
        el('div', { class: 'sc-field' }, [input, st])
      ]));
    });
    return [
      el('div', { class: 'sc-head' }, [
        el('div', { class: 'sc-letter', text: r.letter }),
        el('div', {}, [
          el('div', { class: 'label-sm', text: `Round ${r.roundNum} of ${r.totalRounds}` }),
          el('div', { class: 'sc-timer', id: 'sc-timer', text: '⏳ ' + fmt(r.endsAt - (Date.now() + S.skew)) })
        ])
      ]),
      note(`Everything starts with ${r.letter}. Tap 🎲 to mark a Stretch (max ${r.maxStretch}): worth 2 if it survives, −1 if it’s voted down.`),
      el('div', { class: 'sc-stretch-count', id: 'sc-stretch-count', text: `🎲 Stretches used: ${S.stretch.length}/${r.maxStretch}` }),
      list,
      el('div', { class: 'error-text', id: 'sc-err', text: S.err }),
      el('p', { class: 'center-note', id: 'sc-status', text: statusLine(r, ctx) }),
      el('button', {
        class: meDone ? 'secondary' : 'primary', id: 'sc-done-btn', text: meDone ? 'Not done — keep editing' : 'I’m done',
        onclick: () => emit('sc_done', { answers: S.answers, done: !meDone })
      }),
      ctx.isHost ? el('button', { class: 'ghost small', text: 'End writing now (host)', onclick: () => { if (confirm('End writing for everyone?')) { emit('sc_done', { answers: S.answers, done: true }); emit('sc_endwrite'); } } }) : null
    ];
  };

  function badge(text, cls) { return el('span', { class: 'sc-badge ' + (cls || ''), text }); }
  const ptsText = (p) => (p > 0 ? '+' : '') + p;

  PHASES.review = (room, r, ctx) => {
    const v = r.review;
    const c = v.challenge;
    const out = [
      el('div', { class: 'sc-head' }, [
        el('div', { class: 'sc-letter small', text: r.letter }),
        el('div', {}, [el('div', { class: 'label-sm', text: `Category ${v.ci + 1} of ${r.cats.length} · Round ${r.roundNum}/${r.totalRounds}` }), el('h2', { class: 'sc-cat-title', text: v.cat })])
      ])
    ];
    if (c) {
      const isAuthor = c.authorId === ctx.me;
      const myVote = c.voted.includes(ctx.me);
      const e = v.entries.find(x => x.id === c.authorId);
      const box = el('div', { class: 'sc-challenge' }, [
        el('div', { class: 'sc-ch-title', text: `⚔️ ${c.byName} challenges ${isAuthor ? 'YOUR' : c.authorName + '’s'} answer` }),
        el('div', { class: 'sc-ch-answer', text: '“' + (e ? e.text : '') + '”' + (e && e.stretch ? '  🎲' : '') }),
        el('div', { class: 'sc-ch-sub', text: isAuthor ? 'Make your case out loud! Everyone else votes.' : `${c.authorName}, make your case! Then vote.` })
      ]);
      if (!isAuthor) {
        box.appendChild(el('div', { class: 'sc-vote-btns' }, [
          el('button', { class: 'sc-keep' + (myVote ? ' dim' : ''), text: '👍 Allow it', onclick: () => emit('sc_vote', { v: 'keep' }) }),
          el('button', { class: 'sc-kill' + (myVote ? ' dim' : ''), text: '👎 Kill it', onclick: () => emit('sc_vote', { v: 'reject' }) })
        ]));
        if (myVote) box.appendChild(el('div', { class: 'sc-ch-sub', text: 'Vote in — you can still change it.' }));
      }
      box.appendChild(el('div', { class: 'sc-ch-tally', text: `${c.voted.length}/${c.needed} voted` }));
      if (ctx.isHost) box.appendChild(el('button', { class: 'ghost small', text: 'Close vote now', onclick: () => emit('sc_closevote') }));
      out.push(box);
    }
    const list = el('div', { class: 'sc-entries' });
    v.entries.forEach(e => {
      const mine = e.id === ctx.me;
      const badges = [];
      if (!e.text) badges.push(badge('blank', 'muted'));
      else if (!e.valid) badges.push(badge('wrong letter', 'bad'));
      if (e.dup) badges.push(badge('duplicate', 'muted'));
      if (e.stretch) badges.push(badge('🎲 stretch', 'stretch'));
      if (e.status === 'upheld') badges.push(badge(`✅ survived ${e.tally.keep}–${e.tally.reject}`, 'good'));
      if (e.status === 'rejected') badges.push(badge(`❌ killed ${e.tally.reject}–${e.tally.keep}`, 'bad'));
      const left = r.chLeft[ctx.me] || 0;
      const canChallenge = !c && !mine && e.valid && !e.status && !!e.text;
      list.appendChild(el('div', { class: 'sc-entry' + (e.status === 'rejected' || !e.valid ? ' dead' : '') + (c && c.authorId === e.id ? ' hot' : '') }, [
        el('div', { class: 'sc-entry-main' }, [
          el('div', { class: 'sc-entry-name', text: e.name + (mine ? ' (you)' : '') }),
          el('div', { class: 'sc-entry-text', text: e.text || '—' }),
          el('div', { class: 'sc-badges' }, badges)
        ]),
        el('div', { class: 'sc-entry-side' }, [
          el('div', { class: 'sc-pts' + (e.pts < 0 ? ' neg' : e.pts === 0 ? ' zero' : ''), text: ptsText(e.pts) }),
          canChallenge ? el('button', { class: 'sc-ch-btn' + (left ? '' : ' used'), disabled: left ? null : 'disabled', text: left ? `⚔️ Challenge (${left})` : 'No challenges left', onclick: () => { if (confirm(`Challenge ${e.name}’s “${e.text}”?`)) emit('sc_challenge', { author: e.id }); } }) : null
        ])
      ]));
    });
    out.push(list);
    out.push(el('div', { class: 'spacer' }));
    if (ctx.isHost) {
      const last = v.ci === r.cats.length - 1;
      const nb = el('button', { class: 'primary', text: last ? 'Score the round' : 'Next category →', onclick: () => emit('sc_nextcat') });
      if (c) nb.disabled = true;
      out.push(nb);
      if (v.ci > 0 && !c) out.push(el('button', { class: 'ghost small', text: '← Previous category', onclick: () => emit('sc_prevcat') }));
    } else out.push(note(c ? 'Settle the challenge first.' : 'Challenge anything fishy. The host moves to the next category.'));
    out.push(note(`You have ${r.chLeft[ctx.me] || 0} of ${r.maxChallenges} challenges left this round.`));
    return out;
  };

  function scoreboard(r, showRound) {
    const box = el('div', { class: 'sc-board' });
    r.board.forEach((p, i) => box.appendChild(el('div', { class: 'sc-board-row' + (i === 0 ? ' lead' : '') }, [
      el('span', { class: 'sc-rank', text: (i + 1) + '.' }),
      el('span', { class: 'sc-bname', text: p.name }),
      showRound && p.round !== null ? el('span', { class: 'sc-bround', text: ptsText(p.round) + ' this round' }) : null,
      el('span', { class: 'sc-btotal', text: p.total })
    ])));
    return box;
  }

  function recap(r) {
    const wrap = el('details', { class: 'sc-recap' });
    wrap.appendChild(el('summary', { text: 'See every answer' }));
    r.recap.forEach(c => {
      wrap.appendChild(el('div', { class: 'sc-recap-cat', text: c.cat }));
      c.entries.forEach(e => wrap.appendChild(el('div', { class: 'sc-recap-row' + (e.pts <= 0 ? ' dim' : '') }, [
        el('span', { text: e.name }), el('span', { text: (e.text || '—') + (e.stretch ? ' 🎲' : '') }), el('span', { text: ptsText(e.pts) })
      ])));
    });
    return wrap;
  }

  PHASES.roundEnd = (room, r, ctx) => {
    const last = r.roundNum >= r.totalRounds;
    return [
      el('h2', { text: `Round ${r.roundNum} scores` }),
      scoreboard(r, true),
      recap(r),
      el('div', { class: 'spacer' }),
      ctx.isHost ? el('button', { class: 'primary', text: last ? 'Final scores' : `Start round ${r.roundNum + 1}`, onclick: () => emit('sc_nextround') }) : note('Waiting for the host.')
    ];
  };

  PHASES.results = (room, r, ctx) => {
    const top = r.board[0];
    const tied = r.board.filter(p => p.total === top.total);
    return [
      el('div', { class: 'result-banner civ' }, [
        el('h2', { text: tied.length > 1 ? `🤝 Tie: ${tied.map(p => p.name).join(' & ')}` : `🏆 ${top.name} wins!` }),
        el('p', { style: 'margin-bottom:0', text: `${top.total} points after ${r.totalRounds} round${r.totalRounds > 1 ? 's' : ''}.` })
      ]),
      scoreboard(r, false),
      el('div', { class: 'spacer' }),
      ctx.isHost ? el('button', { class: 'primary', text: 'Back to Lobby', onclick: () => emit('play_again') }) : note('Waiting for the host.')
    ];
  };

  A.VIEWS.scatter = function () {
    const room = A.state.room; const r = room && room.round; if (!r) return;
    const ctx = { me: A.state.playerId, isHost: room.hostId === A.state.playerId };
    syncRound(r);
    if (r.phase !== 'writing') S.err = '';
    const screen = el('div', { class: 'screen' + (r.phase === 'writing' ? ' sc-writing' : '') }, [A.brand(), ...(PHASES[r.phase] || (() => []))(room, r, ctx)]);
    screen.dataset.scRound = r.roundNum;
    screen.id = 'sc-screen-' + r.phase;
    A.root.appendChild(screen);
  };

  // While writing, update the status bits in place instead of redrawing, so the keyboard stays up.
  A.VIEWS.scatter.update = function () {
    const room = A.state.room; const r = room && room.round;
    if (!r || r.phase !== 'writing') return false;
    const screen = document.getElementById('sc-screen-writing');
    if (!screen || screen.dataset.scRound !== String(r.roundNum) || r.roundNum !== S.round) return false;
    // Fill in answers restored from the server (after a reload) without touching the box being typed in
    r.cats.forEach((_, i) => { const inp = document.getElementById('sc-a-' + i); if (inp && inp !== document.activeElement && inp.value !== (S.answers[i] || '')) inp.value = S.answers[i] || ''; });
    const ctx = { me: A.state.playerId };
    const meDone = r.players.some(p => p.id === ctx.me && p.done);
    const st = document.getElementById('sc-status'); if (st) st.textContent = statusLine(r, ctx);
    const btn = document.getElementById('sc-done-btn');
    if (btn) { btn.textContent = meDone ? 'Not done — keep editing' : 'I’m done'; btn.className = meDone ? 'secondary' : 'primary'; btn.onclick = () => emit('sc_done', { answers: S.answers, done: !meDone }); }
    r.cats.forEach((_, i) => { const b = document.getElementById('sc-s-' + i); if (b) b.classList.toggle('on', S.stretch.includes(i)); });
    const sc = document.getElementById('sc-stretch-count'); if (sc) sc.textContent = `🎲 Stretches used: ${S.stretch.length}/${r.maxStretch}`;
    return true;
  };
})();
