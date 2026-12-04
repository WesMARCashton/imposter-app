// Lying C*nt — client.
(function () {
  const A = window.App;
  const { el, socket } = A;
  const S = A.state.lc = { me: null, show: false, hideTimer: null, animated: null, skew: 0, pick: null };
  const emit = (ev, extra) => socket.emit(ev, Object.assign({ code: A.state.code, playerId: A.state.playerId }, extra || {}));
  const note = (text, cls) => el('p', { class: 'center-note' + (cls ? ' ' + cls : ''), text });
  const buzz = (p) => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* ignore */ } };
  const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  let uid = 0;

  socket.on('lc_you', (me) => { S.me = me; if (A.state.view === 'lying') A.render(); });
  socket.on('room_update', (room) => {
    const r = room && room.round;
    if (r && r.game === 'lying' && r.serverNow) S.skew = r.serverNow - Date.now();
  });
  setInterval(() => {
    const n = document.getElementById('lc-timer'); const room = A.state.room; const r = room && room.round;
    if (n && r && r.endsAt) n.textContent = '⏳ ' + fmt(r.endsAt - (Date.now() + S.skew));
  }, 500);

  // A little yellow ball. Striped = yellow with a white band, pool-ball style.
  function ballSvg(type, size) {
    const id = 'lcb' + (++uid);
    const s = size || 120;
    const band = type === 'striped'
      ? `<clipPath id="${id}c"><circle cx="50" cy="50" r="46"/></clipPath>
         <g clip-path="url(#${id}c)"><rect x="0" y="33" width="100" height="34" fill="#fffaf0"/>
         <rect x="0" y="33" width="100" height="2.5" fill="#d99a00" opacity=".7"/><rect x="0" y="64.5" width="100" height="2.5" fill="#d99a00" opacity=".7"/></g>`
      : '';
    const svg = `<svg viewBox="0 0 100 100" width="${s}" height="${s}" xmlns="http://www.w3.org/2000/svg" aria-label="${type} ball">
      <defs><radialGradient id="${id}g" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#fff6a8"/><stop offset=".45" stop-color="#ffd21f"/><stop offset="1" stop-color="#d99a00"/></radialGradient>
      <radialGradient id="${id}s" cx="35%" cy="28%" r="30%"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
      <ellipse cx="50" cy="96" rx="30" ry="4" fill="#000" opacity=".25"/>
      <circle cx="50" cy="50" r="46" fill="url(#${id}g)"/>${band}
      <circle cx="50" cy="50" r="46" fill="url(#${id}s)"/>
    </svg>`;
    const wrap = el('div', { class: 'lc-ball' });
    wrap.innerHTML = svg;
    return wrap;
  }

  function myBallCard() {
    const me = S.me;
    if (!me) return note('Getting your ball…');
    const card = el('button', {
      class: 'lc-mycard' + (S.show ? ' open' : ''), onclick: () => {
        S.show = !S.show; clearTimeout(S.hideTimer);
        if (S.show) S.hideTimer = setTimeout(() => { S.show = false; A.render(); }, 4000);
        A.render();
      }
    });
    if (S.show) {
      card.appendChild(ballSvg(me.ball, 96));
      card.appendChild(el('div', { class: 'lc-mycard-text', text: me.ball === 'striped' ? 'STRIPED. You’re the one. Lie.' : 'Plain. Find the striped ball.' }));
    } else {
      card.appendChild(el('div', { class: 'lc-cover', text: '?' }));
      card.appendChild(el('div', { class: 'lc-mycard-text', text: 'Your ball · tap to peek' }));
    }
    return card;
  }

  function peekCard() {
    const p = S.me && S.me.peek;
    if (!p) return null;
    return el('div', { class: 'lc-peek' }, [
      el('div', { class: 'lc-peek-title', text: '🔍 THE PEEK (only you see this)' }),
      el('div', { class: 'lc-peek-row' }, [ballSvg(p.ball, 44), el('div', {}, [
        el('div', { class: 'lc-peek-name', text: p.name + '’s ball is ' + p.ball.toUpperCase() + '.' }),
        el('div', { class: 'sub', text: 'Tell the truth… or don’t.' })
      ])])
    ]);
  }

  function aliveStrip(r, ctx) {
    return el('div', { class: 'lc-players' }, r.players.map(p => el('div', { class: 'lc-chip' + (p.alive ? '' : ' out') + (p.voted ? ' voted' : '') + (p.id === ctx.me ? ' me' : '') }, [
      el('span', { text: (p.alive ? '' : '✖ ') + p.name + (p.id === ctx.me ? ' (you)' : '') }),
      p.voted ? el('span', { class: 'lc-tick', text: '✓' }) : null
    ])));
  }

  const PHASES = {};

  PHASES.discuss = (room, r, ctx) => [
    el('div', { class: 'lc-head' }, [el('h2', { text: `Round ${r.roundNum}` }), r.endsAt ? el('div', { class: 'lc-timer', id: 'lc-timer', text: '⏳ ' + fmt(r.endsAt - (Date.now() + S.skew)) }) : null]),
    r.tieNote ? note('🤝 Tie vote. Nobody’s out. Talk it out and vote again.', 'lc-tie') : null,
    ctx.alive ? myBallCard() : note('You’re out. Watch and heckle.'),
    ctx.alive ? peekCard() : null,
    r.peekHappened ? note('👀 Someone got a secret peek at another player’s ball this round.') : null,
    aliveStrip(r, ctx),
    note(`${r.aliveCount} players left. One of them has the striped ball.`),
    el('div', { class: 'spacer' }),
    ctx.isHost ? el('button', { class: 'primary', text: 'Start the vote', onclick: () => emit('lc_openvote') }) : note(r.endsAt ? 'Vote opens when the timer ends (or the host starts it).' : 'The host starts the vote when you’re ready.')
  ];

  PHASES.vote = (room, r, ctx) => {
    const out = [el('h2', { text: 'Vote someone out' })];
    if (!ctx.alive) out.push(note('You’re out, so no vote. Enjoy the show.'));
    else {
      out.push(note('Who has the striped ball? You can change your vote until everyone’s in.'));
      const grid = el('div', { class: 'lc-vote-grid' });
      r.players.filter(p => p.alive && p.id !== ctx.me).forEach(p => grid.appendChild(el('button', {
        class: 'lc-vote-btn' + (S.pick === p.id ? ' on' : ''), text: p.name, onclick: () => { S.pick = p.id; emit('lc_vote', { target: p.id }); A.render(); }
      })));
      out.push(grid);
    }
    const voted = r.players.filter(p => p.voted).length;
    out.push(note(`${voted}/${r.aliveCount} voted`));
    out.push(aliveStrip(r, ctx));
    if (ctx.isHost) out.push(el('button', { class: 'ghost small', text: 'Close the vote now', onclick: () => emit('lc_closevote') }));
    return out;
  };

  function confetti(elapsed) {
    const box = el('div', { class: 'lc-confetti' });
    const colors = ['#ffd21f', '#ffffff', '#ff5c8a', '#4fc3f7', '#7cff7c', '#ff9800'];
    for (let i = 0; i < 40; i++) {
      const c = el('span');
      c.style.left = Math.random() * 100 + '%';
      c.style.background = colors[i % colors.length];
      c.style.animationDelay = (1400 + Math.random() * 500 - (elapsed || 0)) + 'ms';
      c.style.animationDuration = (1.4 + Math.random() * 1.2) + 's';
      c.style.transform = `rotate(${Math.random() * 360}deg)`;
      box.appendChild(c);
    }
    return box;
  }

  PHASES.reveal = (room, r, ctx) => {
    const L = r.last;
    // Animation runs off the clock, so a redraw mid-way continues it instead of restarting or skipping it.
    const elapsed = Math.max(0, Date.now() + S.skew - r.revealAt);
    const animate = elapsed < 3200;
    if (S.animated !== r.revealAt) {
      S.animated = r.revealAt; S.pick = null;
      if (animate) setTimeout(() => buzz(L.striped ? [300, 100, 300, 100, 500] : [80, 60, 80]), Math.max(0, 1500 - elapsed));
    }
    const stage = el('div', { class: 'lc-stage' + (animate ? ' anim' : '') + (L.striped ? ' striped' : ' plain') }, [
      el('div', { class: 'lc-stage-title', text: L.name + '’s ball…' }),
      el('div', { class: 'lc-drop' }, [ballSvg(L.striped ? 'striped' : 'plain', 150)]),
      el('div', { class: 'lc-verdict', text: L.striped ? 'STRIPED! 🎉' : 'Plain. 😬' }),
      el('div', { class: 'lc-verdict-sub', text: L.striped ? 'Caught the lying one.' : 'Wrong person. The striped ball is still out there.' }),
      L.striped && animate ? confetti(elapsed) : null
    ]);
    if (animate) stage.style.setProperty('--off', (-elapsed) + 'ms');
    const out = [stage];
    if (L.tally) out.push(note('Votes: ' + L.tally.map(t => `${t.name} ${t.n}`).join(' · ')));
    if (!r.winner) out.push(note(`${r.aliveCount} left.`));
    out.push(el('div', { class: 'spacer' }));
    out.push(ctx.isHost ? el('button', { class: 'primary', text: r.winner ? 'See who won' : 'Next round', onclick: () => emit('lc_next') }) : note('Waiting for the host.'));
    return out;
  };

  PHASES.results = (room, r, ctx) => {
    const village = r.winner === 'village';
    return [
      el('div', { class: 'result-banner ' + (village ? 'civ' : 'imp') }, [
        el('h2', { text: village ? '🏆 Village wins!' : '🦹 The striped ball wins!' }),
        el('p', { style: 'margin-bottom:0', text: r.left ? `${r.left} left the game with the striped ball.` : village ? 'The liar got caught.' : `Survived to the final ${r.aliveCount}.` })
      ]),
      el('div', { class: 'lc-final' }, [ballSvg('striped', 90), el('div', {}, [el('div', { class: 'label-sm', text: 'The striped ball was' }), el('div', { class: 'lc-final-name', text: r.stripedName })])]),
      r.history.length ? el('div', { class: 'lc-history' }, r.history.map(h => el('div', { class: 'lc-hrow' }, [
        el('span', { text: 'Round ' + h.round }), el('span', { text: h.name }), el('span', { text: h.striped ? 'striped' : 'plain' })
      ]))) : null,
      el('div', { class: 'spacer' }),
      ctx.isHost ? el('button', { class: 'primary', text: 'Back to Lobby', onclick: () => emit('play_again') }) : note('Waiting for the host.')
    ];
  };

  A.VIEWS.lying = function () {
    const room = A.state.room; const r = room && room.round; if (!r) return;
    const me = r.players.find(p => p.id === A.state.playerId);
    const ctx = { me: A.state.playerId, isHost: room.hostId === A.state.playerId, alive: !!(me && me.alive) };
    if (r.phase !== 'vote') S.pick = null;
    A.root.appendChild(el('div', { class: 'screen lc-screen' }, [A.brand(), ...(PHASES[r.phase] || (() => []))(room, r, ctx)]));
  };
})();
