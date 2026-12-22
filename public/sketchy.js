// Sketchy — client.
(function () {
  const A = window.App;
  const { el, socket } = A;
  const S = A.state.sk = { me: null, show: false, hideTimer: null, skew: 0, live: null, mine: null, sentIdx: 0, sendTimer: null, canvas: null, sig: null, vote: null };
  const emit = (ev, extra) => socket.emit(ev, Object.assign({ code: A.state.code, playerId: A.state.playerId }, extra || {}));
  const note = (text, cls) => el('p', { class: 'center-note' + (cls ? ' ' + cls : ''), text });
  const buzz = (p) => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* ignore */ } };
  const round = () => { const room = A.state.room; return room && room.round && room.round.game === 'sketchy' ? room.round : null; };
  const LINE = 9; // stroke width in 0–1000 units

  socket.on('sk_you', (me) => {
    const changed = !S.me || S.me.word !== me.word || S.me.fake !== me.fake || S.me.category !== me.category;
    S.me = me;
    if (changed && A.state.view === 'sketchy') { S.sig = null; A.render(); }
  });
  let lastTurnKey = null;
  socket.on('room_update', (room) => {
    const r = room && room.round;
    if (!r || r.game !== 'sketchy') return;
    if (r.serverNow) S.skew = r.serverNow - Date.now();
    if (!S.mine) S.live = r.live || null;
    const key = r.phase + ':' + r.turn;
    if (key !== lastTurnKey) {
      lastTurnKey = key;
      if (r.phase === 'draw' && r.drawer === A.state.playerId) buzz([60, 40, 60]);
      if (r.phase === 'guess' && r.fakeId === A.state.playerId) buzz([200, 80, 200]);
    }
  });
  socket.on('sk_live', (d) => {
    if (S.mine) return;
    if (!S.live || S.live.pid !== d.pid) S.live = { pid: d.pid, color: d.color, pts: [] };
    const from = S.live.pts.length;
    S.live.pts.push(...d.pts);
    drawSegment(S.live, Math.max(0, from - 1));
  });
  socket.on('sk_live_clear', () => { S.live = null; redraw(); });

  setInterval(() => {
    const n = document.getElementById('sk-timer'); const r = round();
    if (n && r && r.guessEndsAt) n.textContent = '\u23f3 ' + Math.max(0, Math.ceil((r.guessEndsAt - (Date.now() + S.skew)) / 1000)) + 's';
  }, 250);

  // ---------- Canvas ----------
  function ctxOf() {
    const c = S.canvas; if (!c) return null;
    const rect = c.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const px = Math.round((rect.width || 300) * dpr);
    if (c.width !== px) { c.width = px; c.height = px; }
    const ctx = c.getContext('2d');
    ctx.setTransform(px / 1000, 0, 0, px / 1000, 0, 0);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = LINE;
    return ctx;
  }
  function strokePath(ctx, s, from) {
    const p = s.pts; if (!p || !p.length) return;
    ctx.strokeStyle = s.color; ctx.fillStyle = s.color;
    if (p.length === 1) { ctx.beginPath(); ctx.arc(p[0][0], p[0][1], LINE / 2, 0, Math.PI * 2); ctx.fill(); return; }
    ctx.beginPath();
    const i0 = from || 0;
    ctx.moveTo(p[i0][0], p[i0][1]);
    for (let i = i0 + 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]);
    ctx.stroke();
  }
  function redraw() {
    const ctx = ctxOf(); if (!ctx) return;
    ctx.fillStyle = '#fffdf7'; ctx.fillRect(0, 0, 1000, 1000);
    const r = round();
    if (r) r.strokes.forEach(s => strokePath(ctx, s));
    const live = S.mine || S.live;
    if (live) strokePath(ctx, live);
  }
  function drawSegment(s, from) {
    const ctx = ctxOf(); if (!ctx) return;
    strokePath(ctx, s, from);
  }
  function myTurn() { const r = round(); return r && r.phase === 'draw' && r.drawer === A.state.playerId; }

  function flush() {
    if (!S.mine) return;
    const pts = S.mine.pts.slice(S.sentIdx);
    if (pts.length) { S.sentIdx = S.mine.pts.length; emit('sk_pts', { pts }); }
  }
  function toPt(e) {
    const rect = S.canvas.getBoundingClientRect();
    return [Math.round((e.clientX - rect.left) / rect.width * 1000), Math.round((e.clientY - rect.top) / rect.height * 1000)];
  }
  function getCanvas() {
    if (S.canvas) return S.canvas;
    const c = document.createElement('canvas');
    c.className = 'sk-canvas';
    c.addEventListener('pointerdown', (e) => {
      if (!myTurn() || S.mine) return;
      e.preventDefault();
      try { c.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      S.mine = { pid: A.state.playerId, color: (S.me && S.me.color) || '#222', pts: [toPt(e)] };
      S.sentIdx = 0;
      drawSegment(S.mine, 0);
      clearInterval(S.sendTimer); S.sendTimer = setInterval(flush, 60);
    });
    c.addEventListener('pointermove', (e) => {
      if (!S.mine) return;
      e.preventDefault();
      const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      const from = S.mine.pts.length - 1;
      events.forEach(ev => {
        const p = toPt(ev); const last = S.mine.pts[S.mine.pts.length - 1];
        if (Math.abs(p[0] - last[0]) + Math.abs(p[1] - last[1]) >= 3 && S.mine.pts.length < 800) S.mine.pts.push(p);
      });
      drawSegment(S.mine, Math.max(0, from));
    });
    const finish = (e) => {
      if (!S.mine) return;
      e && e.preventDefault && e.preventDefault();
      clearInterval(S.sendTimer);
      const s = S.mine;
      // Path length check: a stray tap shouldn't burn your turn.
      let len = 0; for (let i = 1; i < s.pts.length; i++) len += Math.hypot(s.pts[i][0] - s.pts[i - 1][0], s.pts[i][1] - s.pts[i - 1][1]);
      const rest = s.pts.slice(S.sentIdx);
      S.mine = null;
      if (len < 25) { emit('sk_cancel'); S.live = null; redraw(); flashNote('Too short \u2014 try again. One continuous line.'); return; }
      emit('sk_end', { pts: rest });
      S.live = s; // keep it on screen until the room update lands
    };
    c.addEventListener('pointerup', finish);
    c.addEventListener('pointercancel', finish);
    S.canvas = c;
    return c;
  }
  function flashNote(t) {
    const n = document.getElementById('sk-hint'); if (!n) return;
    n.textContent = t; n.classList.add('sk-warn');
    setTimeout(() => { n.classList.remove('sk-warn'); }, 1800);
  }
  window.addEventListener('resize', () => { if (A.state.view === 'sketchy') redraw(); });

  // ---------- Pieces ----------
  function roleCard() {
    const me = S.me;
    if (!me) return note('Getting your card\u2026');
    const card = el('button', {
      class: 'sk-role' + (S.show ? ' open' : '') + (me.fake && S.show ? ' fake' : ''), onclick: () => {
        S.show = !S.show; clearTimeout(S.hideTimer);
        if (S.show) S.hideTimer = setTimeout(() => { S.show = false; S.sig = null; A.render(); }, 5000);
        S.sig = null; A.render();
      }
    });
    card.appendChild(el('div', { class: 'sk-cat', text: me.category }));
    if (S.show) card.appendChild(el('div', { class: 'sk-word', text: me.fake ? 'You\u2019re the FAKE' : me.word }));
    else card.appendChild(el('div', { class: 'sk-word hidden', text: 'Tap to see your word' }));
    if (S.show && me.fake) card.appendChild(el('div', { class: 'sk-sub', text: 'Blend in. Don\u2019t get caught.' }));
    return card;
  }
  function legend(r, highlight) {
    const wrap = el('div', { class: 'sk-legend' });
    r.players.forEach(p => wrap.appendChild(el('span', { class: 'sk-chip' + (p.id === highlight ? ' on' : '') }, [
      el('i', { style: 'background:' + p.color }), el('span', { text: p.name + (p.id === A.state.playerId ? ' (you)' : '') })
    ])));
    return wrap;
  }
  function canvasBox() {
    const box = el('div', { class: 'sk-canvas-wrap' });
    box.appendChild(getCanvas());
    return box;
  }
  const nameOf = (r, id) => { const p = r.players.find(x => x.id === id); return p ? p.name : '?'; };

  function view() {
    const room = A.state.room; const r = round();
    if (!r) return;
    const isHost = room.hostId === A.state.playerId;
    const kids = [A.brand()];
    if (r.phase !== 'vote' && r.phase !== 'results') S.vote = null;
    S.sig = r.phase + ':' + r.turn + ':' + (r.result ? 1 : 0);

    if (r.phase === 'reveal') {
      kids.push(el('h2', { text: 'Sketchy' }));
      kids.push(roleCard());
      kids.push(note('Everyone draws ONE line per turn. Prove you know the word without giving it away. One of you is faking it.'));
      kids.push(el('div', { class: 'label', text: 'Drawing order' }));
      kids.push(legend(r));
      kids.push(isHost ? el('button', { class: 'primary', text: 'Start drawing', onclick: () => emit('sk_begin') }) : note('Waiting for the host to start\u2026'));
    } else if (r.phase === 'draw') {
      const mine = r.drawer === A.state.playerId;
      kids.push(el('div', { class: 'sk-top' }, [
        el('span', { class: 'sk-cat-pill', text: r.category }),
        el('span', { class: 'sk-lap', text: 'Lap ' + r.lap + '/' + r.laps })
      ]));
      kids.push(el('div', { class: 'sk-turn' + (mine ? ' mine' : ''), text: mine ? 'Your turn \u270f\ufe0f' : nameOf(r, r.drawer) + ' is drawing\u2026' }));
      kids.push(canvasBox());
      kids.push(el('p', { id: 'sk-hint', class: 'center-note', text: mine ? 'One continuous line. Lift your finger and your turn is over.' : 'Watch closely. Who looks lost?' }));
      kids.push(legend(r, r.drawer));
      kids.push(roleCard());
    } else if (r.phase === 'vote') {
      kids.push(el('h2', { text: 'Who\u2019s the Fake?' }));
      kids.push(el('div', { class: 'sk-top' }, [el('span', { class: 'sk-cat-pill', text: r.category })]));
      kids.push(canvasBox());
      const list = el('div', { class: 'sk-votes' });
      r.players.forEach(p => {
        if (p.id === A.state.playerId) return;
        list.appendChild(el('button', {
          class: 'sk-vote' + (S.vote === p.id ? ' picked' : ''), onclick: () => { S.vote = p.id; emit('sk_vote', { target: p.id }); S.sig = null; A.render(); }
        }, [el('i', { style: 'background:' + p.color }), el('span', { text: p.name })]));
      });
      kids.push(list);
      kids.push(note(r.votedCount + ' of ' + r.players.length + ' voted. You can change your vote until everyone\u2019s in.'));
      if (isHost) kids.push(el('button', { class: 'secondary', text: 'Close the vote now', onclick: () => emit('sk_closevote') }));
    } else if (r.phase === 'guess') {
      const fake = r.fakeId === A.state.playerId;
      kids.push(el('h2', { text: fake ? 'Caught! Last chance.' : r.fakeName + ' was the Fake!' }));
      kids.push(el('div', { id: 'sk-timer', class: 'sk-timer', text: '' }));
      if (fake) {
        kids.push(note('Pick the word. Get it right and you still win.'));
        kids.push(el('div', { class: 'sk-top' }, [el('span', { class: 'sk-cat-pill', text: r.category })]));
        const g = el('div', { class: 'sk-guess' });
        r.guessOptions.forEach(w => g.appendChild(el('button', { class: 'secondary', text: w, onclick: () => emit('sk_guess', { word: w }) })));
        kids.push(g);
      } else {
        kids.push(note(r.fakeName + ' gets one shot at the word\u2026'));
        kids.push(canvasBox());
      }
    } else if (r.phase === 'results') {
      const res = r.result;
      const fakeWon = res.winner === 'fake';
      const iAmFake = res.fake === A.state.playerId;
      const iWon = iAmFake ? fakeWon : !fakeWon;
      const why = {
        tie: 'The vote was a tie, so the Fake slipped away.',
        wrong: 'You voted out ' + res.votedName + ', who knew the word.',
        guess_right: res.fakeName + ' got caught, but guessed the word.',
        guess_wrong: res.fakeName + ' got caught and guessed \u201c' + res.guess + '\u201d.',
        guess_timeout: res.fakeName + ' got caught and ran out of time.',
        left: 'The Fake left the game.',
        too_few: 'Too few players left.'
      }[res.reason] || '';
      kids.push(el('div', { class: 'sk-result ' + (iWon ? 'win' : 'lose') }, [
        el('div', { class: 'sk-result-big', text: fakeWon ? '\ud83c\udfad The Fake wins' : '\ud83c\udfa8 The Artists win' }),
        el('div', { text: why })
      ]));
      kids.push(el('div', { class: 'sk-reveal' }, [
        el('div', {}, [el('span', { class: 'label', text: 'The word: ' }), el('b', { text: res.word }), el('span', { text: ' (' + res.category + ')' })]),
        el('div', {}, [el('span', { class: 'label', text: 'The Fake: ' }), el('b', { text: res.fakeName })])
      ]));
      kids.push(canvasBox());
      kids.push(legend(r, res.fake));
      const t = el('div', { class: 'sk-tally' });
      r.players.forEach(p => {
        const n = (res.tally || {})[p.id] || 0;
        t.appendChild(el('div', { class: 'sk-tally-row' + (p.id === res.fake ? ' fake' : '') }, [
          el('i', { style: 'background:' + p.color }),
          el('span', { text: p.name + (p.id === res.fake ? ' \ud83c\udfad' : '') }),
          el('span', { class: 'sk-tally-n', text: n + ' vote' + (n === 1 ? '' : 's') }),
          el('span', { class: 'sk-tally-for', text: p.votedFor ? '\u2192 ' + nameOf(r, p.votedFor) : '' })
        ]));
      });
      kids.push(t);
      if (isHost) kids.push(el('button', { class: 'primary', text: 'Play again (new word)', onclick: () => { S.vote = null; emit('sk_again'); } }));
      else kids.push(note('Waiting for the host\u2026'));
    }

    A.root.appendChild(el('div', { class: 'screen sk-screen' }, kids));
    requestAnimationFrame(redraw);
  }

  A.VIEWS.sketchy = view;
  // In-place update while drawing so the canvas never flickers.
  A.VIEWS.sketchy.update = function () {
    const r = round();
    if (!r || !S.sig || !S.canvas || !document.body.contains(S.canvas)) return false;
    if (r.phase === 'reveal') S.vote = null;
    const sig = r.phase + ':' + r.turn + ':' + (r.result ? 1 : 0);
    if (sig !== S.sig) return false;
    if (r.phase === 'vote') { return false; }
    redraw();
    return true;
  };
})();
