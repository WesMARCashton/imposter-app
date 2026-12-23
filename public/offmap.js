// The Weasel (internal id: offmap) \u2014 client views. Plugs into window.App from app.js.
(function () {
  const A = window.App;
  const { el, socket } = A;
  const O = A.state.om = { key: '', crossed: new Set(), guessMode: false, vote: null, skew: 0, lastServerNow: 0, chaosAt: null };

  const PIN_SVG = `
<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-label="Location">
  <circle cx="60" cy="60" r="57" fill="#142033" stroke="#4A8FE7" stroke-width="4"/>
  <path d="M60 24 C45 24 34 35 34 50 C34 70 60 96 60 96 C60 96 86 70 86 50 C86 35 75 24 60 24 Z" fill="#4A8FE7"/>
  <circle cx="60" cy="50" r="11" fill="#142033"/>
</svg>`;
  const SPY_SVG = `
<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-label="Weasel">
  <circle cx="60" cy="60" r="57" fill="#2A0F12" stroke="#C24949" stroke-width="4"/>
  <path d="M30 52 L40 30 Q60 24 80 30 L90 52 Z" fill="#C24949"/>
  <rect x="24" y="50" width="72" height="7" rx="3.5" fill="#C24949"/>
  <circle cx="45" cy="72" r="11" fill="none" stroke="#EDEEF0" stroke-width="4"/>
  <circle cx="75" cy="72" r="11" fill="none" stroke="#EDEEF0" stroke-width="4"/>
  <path d="M56 72 Q60 68 64 72" fill="none" stroke="#EDEEF0" stroke-width="4"/>
</svg>`;

  // Question deck: truly random draw from questions this device hasn't seen yet.
  // "Seen" is remembered across games (localStorage), so repeats only come back after the whole deck is used.
  // History lets you step back to earlier questions.
  const SEEN_KEY = 'om_seen_questions';
  const loadSeen = () => { try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || '[]')); } catch (e) { return new Set(); } };
  const saveSeen = (set) => { try { localStorage.setItem(SEEN_KEY, JSON.stringify([...set])); } catch (e) { /* ignore */ } };
  O.history = O.history || [];
  O.hIdx = O.hIdx == null ? -1 : O.hIdx;

  function drawQuestion() {
    const all = window.OFFMAP_QUESTIONS || [];
    if (!all.length) return null;
    let seen = loadSeen();
    const recent = new Set(O.history.slice(-10));
    let pool = all.filter(q => !seen.has(q) && !recent.has(q));
    if (!pool.length) { seen = new Set(); pool = all.filter(q => !recent.has(q)); if (!pool.length) pool = all; }
    const buf = new Uint32Array(1);
    (window.crypto || window.msCrypto).getRandomValues(buf);
    const q = pool[buf[0] % pool.length];
    seen.add(q); saveSeen(seen);
    return q;
  }
  function nextQuestion() {
    if (O.hIdx < O.history.length - 1) { O.hIdx++; return; }
    const q = drawQuestion();
    if (!q) return;
    O.history.push(q);
    if (O.history.length > 200) O.history.shift();
    O.hIdx = O.history.length - 1;
  }
  function prevQuestion() { if (O.hIdx > 0) O.hIdx--; }

  function questionCard() {
    if (O.hIdx < 0) nextQuestion();
    const q = O.history[O.hIdx];
    if (!q) return null;
    const back = el('button', { class: 'secondary small', text: '\u2190 Previous', onclick: () => { prevQuestion(); A.render(); } });
    if (O.hIdx <= 0) back.disabled = true;
    return el('div', { class: 'om-qcard' }, [
      el('div', { class: 'om-qcard-label', text: 'Need a question? Ask someone:' }),
      el('div', { class: 'om-qcard-text', text: q }),
      el('div', { class: 'om-qcard-actions' }, [
        back,
        el('button', { class: 'secondary small', text: 'Skip \u2192', onclick: () => { nextQuestion(); A.render(); } })
      ])
    ]);
  }

  // Vote alert: vibrate (Android) + a full-screen flash every phone can see (iPhones don't allow vibration from the web).
  function voteAlert() {
    try { if (navigator.vibrate) navigator.vibrate([300, 120, 300, 120, 300]); } catch (e) { /* ignore */ }
    const f = el('div', { class: 'om-flash' }, [el('div', { class: 'om-flash-text', text: '\ud83d\uddf3\ufe0f Time to vote!' })]);
    document.body.appendChild(f);
    setTimeout(() => f.remove(), 1600);
  }

  // Chaos alert: every phone flashes + buzzes when the round gets re-dealt.
  function chaosAlert() {
    try { if (navigator.vibrate) navigator.vibrate([200, 80, 200, 80, 600]); } catch (e) { /* ignore */ }
    const f = el('div', { class: 'om-flash om-chaos-flash' }, [
      el('div', { class: 'om-chaos-swirl', text: '\ud83c\udf00' }),
      el('div', { class: 'om-flash-text', text: 'CHAOS!' }),
      el('div', { class: 'om-chaos-sub', text: 'New location. New jobs. Maybe a new Weasel. Check your card.' })
    ]);
    document.body.appendChild(f);
    setTimeout(() => f.remove(), 3200);
  }

  function reshuffleAlert() {
    try { if (navigator.vibrate) navigator.vibrate([200, 80, 200, 80, 600]); } catch (e) { /* ignore */ }
    const f = el('div', { class: 'om-flash om-chaos-flash' }, [
      el('div', { class: 'om-chaos-swirl', text: '\ud83d\udd00' }),
      el('div', { class: 'om-flash-text', text: 'RESHUFFLE!' }),
      el('div', { class: 'om-chaos-sub', text: 'New locations, new jobs, new Weasels (same number, different people). Check your card.' })
    ]);
    document.body.appendChild(f);
    setTimeout(() => f.remove(), 3200);
  }

  const WEASEL_SVG = `
<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-label="Weasel">
  <defs><clipPath id="wz-clip"><circle cx="60" cy="60" r="55"/></clipPath></defs>
  <circle cx="60" cy="60" r="57" fill="#2A0F12" stroke="#C24949" stroke-width="4"/>
  <g clip-path="url(#wz-clip)">
    <path d="M30 124 Q34 92 60 89 Q86 92 90 124 Z" fill="#9A5B2E"/>
    <path d="M46 124 Q48 98 60 96 Q72 98 74 124 Z" fill="#F3E3C6"/>
  </g>
  <circle cx="35" cy="33" r="11" fill="#9A5B2E"/><circle cx="35" cy="33" r="5.5" fill="#E2A98C"/>
  <circle cx="85" cy="33" r="11" fill="#9A5B2E"/><circle cx="85" cy="33" r="5.5" fill="#E2A98C"/>
  <path d="M60 22 C84 22 94 40 92 56 C90 74 76 90 60 92 C44 90 30 74 28 56 C26 40 36 22 60 22 Z" fill="#9A5B2E"/>
  <path d="M38 66 C44 60 52 62 60 64 C68 62 76 60 82 66 C80 80 70 90 60 90 C50 90 40 80 38 66 Z" fill="#F3E3C6"/>
  <path d="M30 50 C40 42 50 46 60 50 C70 46 80 42 90 50 C88 60 78 62 70 58 C66 56 62 56 60 57 C58 56 54 56 50 58 C42 62 32 60 30 50 Z" fill="#2A1A10"/>
  <ellipse cx="46" cy="52" rx="5" ry="3" fill="#F7D25A"/><circle cx="47.5" cy="52" r="1.8" fill="#111"/>
  <ellipse cx="74" cy="52" rx="5" ry="3" fill="#F7D25A"/><circle cx="75.5" cy="52" r="1.8" fill="#111"/>
  <path d="M38 43 L53 47" stroke="#2A1A10" stroke-width="3.2" stroke-linecap="round"/>
  <path d="M82 43 L67 47" stroke="#2A1A10" stroke-width="3.2" stroke-linecap="round"/>
  <ellipse cx="60" cy="68" rx="5" ry="3.5" fill="#2A1A10"/>
  <path d="M52 76 Q60 80 69 73" fill="none" stroke="#2A1A10" stroke-width="2.4" stroke-linecap="round"/>
  <g stroke="#2A1A10" stroke-width="1.2" stroke-linecap="round" opacity="0.7">
    <path d="M44 70 L26 66"/><path d="M44 73 L27 76"/><path d="M76 70 L94 66"/><path d="M76 73 L93 76"/>
  </g>
</svg>`;
  A.WEASEL_SVG = WEASEL_SVG;
  const svgBox = (markup, cls) => { const d = el('div', { class: cls }); d.innerHTML = markup; return d; };
  const note = (text) => el('p', { class: 'center-note', text });
  const hostBtn = (text, cls) => el('button', { class: cls || 'primary', text, onclick: () => socket.emit('om_advance', { code: A.state.code, playerId: A.state.playerId }) });

  // Role card: identical layout for Weasel and crew.
  A.buildOffmapCard = function (role) {
    if (role.mode === 'mole') return moleCard(role);
    const card = el('div', { class: 'card' });
    const hint = el('div', { class: 'hint', text: 'Press and hold to peek' });
    card.appendChild(el('div', { class: 'lamp' }));
    card.appendChild(hint);
    card.appendChild(el('div', { class: 'content blank' }, [el('div', { class: 'role-word', text: '?' })]));
    if (role.agent) {
      card.appendChild(el('div', { class: 'content secret' }, [
        el('div', { class: 'role-logo om-agent-logo', text: '\ud83d\udd75\ufe0f' }),
        el('div', { class: 'role-label weasel', text: 'DOUBLE AGENT' }),
        el('div', { class: 'category-tag', text: 'The Weasel is' }),
        el('div', { class: 'role-word', text: role.weaselName }),
        el('div', { class: 'category-tag', text: 'You don\u2019t know the location. Act like crew and keep the Weasel safe. You win if they win.' })
      ]));
      holdToPeek(card, hint);
      return card;
    }
    card.appendChild(el('div', { class: 'content secret' }, [
      svgBox(role.spy ? WEASEL_SVG : PIN_SVG, 'role-logo'),
      el('div', { class: 'role-label' + (role.spy ? ' weasel' : ' om'), text: role.spy ? 'YOU ARE THE WEASEL' : 'LOCATION' }),
      el('div', { class: 'role-word', text: role.spy ? '???' : role.location }),
      el('div', { class: 'category-tag', text: role.spy ? 'Figure out where everyone is.' : 'Your job: ' + role.job })
    ]));
    const startPeek = (e) => { e.preventDefault(); card.classList.add('peeking'); hint.textContent = 'Release to hide'; };
    const endPeek = () => { card.classList.remove('peeking'); hint.textContent = 'Press and hold to peek'; };
    card.addEventListener('touchstart', startPeek, { passive: false });
    card.addEventListener('touchend', endPeek);
    card.addEventListener('mousedown', startPeek);
    card.addEventListener('mouseup', endPeek);
    card.addEventListener('mouseleave', endPeek);
    return card;
  };

  // ---------- Mole mode ----------
  function holdToPeek(card, hint) {
    const startPeek = (e) => { e.preventDefault(); card.classList.add('peeking'); hint.textContent = 'Release to hide'; };
    const endPeek = () => { card.classList.remove('peeking'); hint.textContent = 'Press and hold to peek'; };
    card.addEventListener('touchstart', startPeek, { passive: false });
    card.addEventListener('touchend', endPeek);
    card.addEventListener('mousedown', startPeek);
    card.addEventListener('mouseup', endPeek);
    card.addEventListener('mouseleave', endPeek);
  }
  function moleCard(role) {
    const card = el('div', { class: 'card' });
    const hint = el('div', { class: 'hint', text: 'Press and hold to peek' });
    card.appendChild(el('div', { class: 'lamp' }));
    card.appendChild(hint);
    card.appendChild(el('div', { class: 'content blank' }, [el('div', { class: 'role-word', text: '?' })]));
    card.appendChild(el('div', { class: 'content secret' }, role.mole ? [
      svgBox(WEASEL_SVG, 'role-logo'),
      el('div', { class: 'role-label weasel', text: 'YOU\u2019RE A WEASEL' }),
      el('div', { class: 'role-word', text: role.location }),
      el('div', { class: 'category-tag', text: `Your job: ${role.job}. Everyone else is somewhere similar but different. Bluff.${role.hidden ? ' Other Weasels might be here too.' : role.moleCount > 1 ? ' The other Weasel' + (role.moleCount > 2 ? 's are' : ' is') + ' here too.' : ''}` })
    ] : [
      svgBox(PIN_SVG, 'role-logo'),
      el('div', { class: 'role-label om', text: 'LOCATION' }),
      el('div', { class: 'role-word', text: role.location }),
      el('div', { class: 'category-tag', text: `Your job: ${role.job}. ${role.hidden ? 'Some Weasels (nobody knows how many) are' : role.moleCount > 1 ? role.moleCount + ' Weasels are' : 'A Weasel is'} somewhere similar. Find them.` })
    ]));
    holdToPeek(card, hint);
    return card;
  }

  const MOLE = {};
  const M = { suspect: null, loc: null, key: '', animated: null };
  const molesLeftOf = (r) => r.molesLeftNow;
  const leftLabel = (r) => r.hidden ? '\ud83d\udc3e ? Weasels left' : `\ud83d\udc3e ${r.molesLeftNow} Weasel${r.molesLeftNow === 1 ? '' : 's'} left`;
  setInterval(() => {
    const n = document.getElementById('om-cb-timer'); const rr = A.state.room && A.state.room.round;
    if (n && rr && rr.cb) n.textContent = '\u23f3 ' + Math.max(0, Math.ceil((rr.cb.endsAt - (Date.now() + O.skew)) / 1000)) + 's';
  }, 250);
  function moleChips(r, ctx) {
    return el('div', { class: 'lc-players' }, r.players.map(p => el('div', { class: 'lc-chip' + (p.alive ? '' : ' out') + (p.voted ? ' voted' : '') + (p.id === ctx.me ? ' me' : '') }, [
      el('span', { text: (p.alive ? '' : '\u2716 ') + p.name + (p.id === ctx.me ? ' (you)' : '') }), p.voted ? el('span', { class: 'lc-tick', text: '\u2713' }) : null
    ])));
  }
  const iAmIn = (r, ctx) => { const me = r.players.find(p => p.id === ctx.me); return !!(me && me.alive); };

  MOLE.reveal = (room, r, ctx) => {
    if (!A.state.myRole || A.state.myRole.mode !== 'mole') return [note('Dealing\u2026')];
    return [el('div', { class: 'card-reveal' }, [
      A.buildPeekCard(),
      el('p', { text: r.hidden ? '\ud83d\udc3e Weasel Pack, hidden count: nobody knows how many Weasels there are. After each elimination, you decide together whether to keep hunting or end it.' : `\ud83d\udc3e Weasel Pack: ${r.moleCount} Weasel${r.moleCount > 1 ? 's are' : ' is'} at a similar but different location. Catch them, and figure out where they are.` }),
      r.comebackOn ? note('\u23ea Comeback is on: voted out? You get 10 seconds to guess the other side\u2019s location to get back in.') : null,
      ctx.isHost ? hostBtn('Start Questions') : note('Waiting for the host to start.')
    ])];
  };

  MOLE.play = (room, r, ctx) => {
    const out = [];
    out.push(el('div', { class: 'om-mole-head' }, [
      el('h2', { text: r.roundNum === 1 ? `${r.firstAskerName}${r.firstAskerId === ctx.me ? ' (you)' : ''} asks first.` : `Round ${r.roundNum}` }),
      el('div', { class: 'om-mole-left', text: leftLabel(r) })
    ]));
    if (iAmIn(r, ctx)) out.push(questionCard());
    if (r.tieNote) out.push(el('div', { class: 'om-chaos-note', text: '\ud83e\udd1d Tie vote. Nobody\u2019s out. Keep asking and vote again.' }));
    if (!iAmIn(r, ctx)) out.push(note('You\u2019re out. Watch, and no hints!'));
    out.push(moleChips(r, ctx));
    out.push(el('div', { class: 'label-sm', text: 'Where are the Weasels? (tap to cross off)' }));
    out.push(locationGrid(r, {}));
    const voteLeft = r.voteUnlockAt ? r.voteUnlockAt - (Date.now() + O.skew) : 0;
    if (voteLeft > 0) {
      const lock = el('button', { class: 'om-request-btn om-vote-lock', text: '\ud83d\udd12 Voting opens in ' + fmtMs(voteLeft) });
      lock.dataset.label = '\ud83d\udd12 Voting opens in '; lock.disabled = true;
      out.push(el('div', { class: 'om-request' }, [lock]));
      return out;
    }
    if (iAmIn(r, ctx)) {
      const asked = !!O.requestedVote;
      out.push(el('div', { class: 'om-request' }, [
        el('button', { class: 'om-request-btn' + (asked ? ' on' : ''), text: asked ? '\u2705 You asked for a vote (tap to undo)' : '\ud83d\uddf3\ufe0f Ask for a vote', onclick: () => {
          O.requestedVote = !asked; socket.emit('om_request_vote', { code: A.state.code, playerId: A.state.playerId, on: !asked }); A.render(); } }),
        el('div', { class: 'om-request-count', text: `${r.voteRequestCount}/${r.voteRequestNeeded} asked. Majority opens the vote.` })
      ]));
    }
    if (ctx.isHost) out.push(hostBtn('Call the Vote'));
    return out;
  };

  MOLE.mole_vote = (room, r, ctx) => {
    const out = [el('h2', { text: 'Vote: who\u2019s a Weasel, and where are they?' })];
    const voted = r.players.filter(p => p.voted).length;
    if (!iAmIn(r, ctx)) out.push(note('You\u2019re out, so no vote.'));
    else {
      const mine = r.players.find(p => p.id === ctx.me);
      out.push(el('div', { class: 'label-sm', text: '1. Who\u2019s a Weasel?' }));
      const grid = el('div', { class: 'lc-vote-grid' });
      r.players.filter(p => p.alive && p.id !== ctx.me).forEach(p => grid.appendChild(el('button', {
        class: 'lc-vote-btn' + (M.suspect === p.id ? ' on' : ''), text: p.name, onclick: () => { M.suspect = p.id; A.render(); }
      })));
      out.push(grid);
      out.push(el('div', { class: 'label-sm', text: '2. The Weasels\u2019 location (only counts if you\u2019re crew)' }));
      const lg = el('div', { class: 'om-grid' });
      r.locations.forEach(name => lg.appendChild(el('button', { class: 'om-loc' + (M.loc === name ? ' picked' : '') + (O.crossed.has(name) ? ' crossed' : ''), text: name, onclick: () => { M.loc = name; A.render(); } })));
      out.push(lg);
      const ready = M.suspect && M.loc;
      const b = el('button', { class: 'primary', text: mine && mine.voted ? 'Update my vote' : 'Lock in my vote', onclick: () => {
        socket.emit('om_mole_vote', { code: A.state.code, playerId: A.state.playerId, suspect: M.suspect, location: M.loc });
      } });
      if (!ready) b.disabled = true;
      out.push(b);
      if (mine && mine.voted) out.push(note('Vote in. You can change it until everyone\u2019s voted.'));
    }
    out.push(note(`${voted}/${r.aliveCount} voted`));
    if (ctx.isHost) out.push(hostBtn('Close the vote now', 'ghost small'));
    return out;
  };

  MOLE.mole_reveal = (room, r, ctx) => {
    const L = r.last;
    if (L && L.back) return [
      el('div', { class: 'lc-stage om-mole-stage plain' }, [
        el('div', { class: 'lc-stage-title', text: `${L.name} guessed right\u2026` }),
        el('div', { class: 'lc-ball om-mole-big', text: '\u23ea' }),
        el('div', { class: 'lc-verdict', text: 'THEY\u2019RE BACK!' }),
        el('div', { class: 'lc-verdict-sub', text: '\ud83d\udd00 Full reshuffle: new locations, new jobs, and the Weasels were re-dealt. Check your card.' })
      ]),
      r.gameOver ? note(r.molesLeftNow === 0 ? 'The reshuffle dealt zero Weasels. Crew wins!' : '\ud83d\udc3e The reshuffle made the Weasels half the table. Weasels win!') : null,
      el('div', { class: 'spacer' }),
      ctx.isHost ? hostBtn(r.gameOver ? 'See the scores' : 'Next round') : note('Waiting for the host.')
    ];
    const elapsed = Math.max(0, Date.now() + O.skew - r.revealAt);
    const animate = elapsed < 3000;
    if (M.animated !== r.revealAt) { M.animated = r.revealAt; if (animate) setTimeout(() => { try { navigator.vibrate && navigator.vibrate(L.mole ? [300, 100, 300, 100, 500] : [80, 60, 80]); } catch (e) { /* ignore */ } }, Math.max(0, 1500 - elapsed)); }
    const stage = el('div', { class: 'lc-stage om-mole-stage' + (animate ? ' anim' : '') + (L.mole ? ' striped' : ' plain') }, [
      el('div', { class: 'lc-stage-title', text: `${L.name} is out\u2026` }),
      el('div', { class: 'lc-drop' }, [L.mole ? svgBox(WEASEL_SVG, 'lc-ball om-mole-weasel') : el('div', { class: 'lc-ball om-mole-big', text: '\ud83e\uddd1' })]),
      el('div', { class: 'lc-verdict', text: L.mole ? 'WEASEL! \ud83c\udf89' : 'Clean. \ud83d\ude2c' }),
      el('div', { class: 'lc-verdict-sub', text: L.mole ? 'Caught one.' : 'Crew. They were telling the truth.' })
    ]);
    if (animate) stage.style.setProperty('--off', (-elapsed) + 'ms');
    const left = molesLeftOf(r);
    return [
      stage,
      L.tally ? note('Votes: ' + L.tally.map(t => `${t.name} ${t.n}`).join(' \u00b7 ')) : null,
      L.missed ? note(L.missed === 'timeout' ? 'Ran out of time on the comeback.' : 'Missed the comeback guess.') : null,
      r.gameOver ? note('\ud83d\udc3e The Weasels are now half the table. The crew can\u2019t outvote them. Weasels win!')
        : r.hidden ? null : note(!left ? 'That was the last Weasel!' : `\ud83d\udc3e ${left} Weasel${left === 1 ? '' : 's'} still hiding.`),
      el('div', { class: 'spacer' }),
      ...(r.hidden && !r.gameOver ? endVoteBox(r, ctx) : [ctx.isHost ? hostBtn(r.gameOver ? 'See the scores' : 'Next round') : note('Waiting for the host.')])
    ];
  };

  function endVoteBox(r, ctx) {
    const inGame = iAmIn(r, ctx);
    const mine = (r.endVoted || []).includes(ctx.me);
    const emitEnd = (end) => socket.emit('om_mole_end', { code: A.state.code, playerId: A.state.playerId, end });
    return [
      el('h2', { text: 'Any Weasels left?' }),
      note('One "Keep going" and the hunt goes on. If everyone still in taps "End game", it ends: crew wins only if no Weasels are left.'),
      inGame ? el('div', { class: 'om-end-btns' }, [
        el('button', { class: 'primary', text: '\ud83d\udd0e Keep going', onclick: () => emitEnd(false) }),
        el('button', { class: mine ? 'danger on' : 'danger', text: mine ? '\ud83c\udfc1 You said end' : '\ud83c\udfc1 End game', onclick: () => { if (!mine) emitEnd(true); } })
      ]) : note('You\u2019re out. The players still in decide.'),
      note(`${r.endVoteCount}/${r.aliveCount} want to end`)
    ];
  };

  MOLE.comeback = (room, r, ctx) => {
    const cb = r.cb;
    const mineCb = cb && cb.id === ctx.me;
    const g = A.state.myRole && A.state.myRole.comebackGuess;
    const out = [el('div', { id: 'om-cb-timer', class: 'timer om-timer om-guess-timer', text: '' })];
    if (mineCb) {
      out.push(el('h2', { text: 'You\u2019re voted out\u2026 unless!' }));
      out.push(el('p', { text: g && g.target === 'crew' ? 'You\u2019re a Weasel. Tap the CREW\u2019s location to get back in. One shot.' : 'Tap where the WEASELS are to get back in. One shot.' }));
      out.push(note('Right = you\u2019re back with a brand-new secret card (could be Weasel, could be crew). Wrong = you\u2019re out.'));
      const grid = el('div', { class: 'om-grid guessing' });
      r.locations.forEach(name => grid.appendChild(el('button', { class: 'om-loc' + (O.crossed.has(name) ? ' crossed' : ''), text: name, onclick: () => socket.emit('om_mole_cb', { code: A.state.code, playerId: A.state.playerId, location: name }) })));
      out.push(grid);
    } else {
      out.push(el('h2', { text: `${cb ? cb.name : '?'} has 10 seconds\u2026` }));
      out.push(note('They were voted out, but they get one guess to come back. Their role stays secret unless they miss.'));
      if (cb && cb.tally) out.push(note('Votes: ' + cb.tally.map(t => `${t.name} ${t.n}`).join(' \u00b7 ')));
    }
    return out;
  };

  MOLE.results = (room, r, ctx) => {
    const res = r.result;
    return [
      el('div', { class: 'result-banner civ' }, [
        el('h2', { text: { moles_took_over: '\ud83d\udc3e The Weasels took over', moles_survived: '\ud83d\udc3e Ended too early. Weasels survived!', crew_called_it: '\ud83d\udd0e Called it. No Weasels left!' }[res.reason] || '\ud83d\udd0e All Weasels caught' }),
        el('p', { style: 'margin-bottom:0', text: `Crew: ${res.location}. Weasels: ${res.weaselLocation}.` })
      ]),
      note('Weasels at the end: ' + (res.moles.join(', ') || 'none') + ` (${res.moles.length})`),
      r.comebacks && r.comebacks.length ? note('\u23ea Comebacks: ' + r.comebacks.map(c => `${c.name} (${c.was === 'mole' ? 'Weasel' : 'crew'} \u2192 ${c.now === 'mole' ? 'Weasel' : 'crew'})`).join(', ')) : null,
      el('div', { class: 'sc-board' }, res.scores.map((p, i) => el('div', { class: 'sc-board-row' + (i === 0 ? ' lead' : '') }, [
        el('span', { class: 'sc-rank', text: (i + 1) + '.' }),
        el('span', { class: 'sc-bname', text: p.name + (p.mole ? ' \ud83d\udc3e' : '') }),
        el('span', { class: 'sc-bround', text: p.mole ? 'Weasel' : `${p.right} right vote${p.right === 1 ? '' : 's'}${p.guess ? ' \u00b7 ' + (p.guess === res.weaselLocation ? '\u2705 ' : '\u274c ') + p.guess : ''}` }),
        el('span', { class: 'sc-btotal', text: p.pts })
      ]))),
      el('div', { class: 'lc-history' }, r.history.map(h => el('div', { class: 'lc-hrow' }, [el('span', { text: 'Round ' + h.round }), el('span', { text: h.name }), el('span', { text: h.mole ? 'Weasel' : 'crew' })]))),
      note('Scoring: +1 per vote on a real Weasel, +3 for the right guess at the Weasels\u2019 location. Weasels: +1 per round survived, +2 for the last Weasel standing.'),
      el('div', { class: 'spacer' }),
      ctx.isHost ? el('button', { class: 'primary', text: 'Back to Lobby', onclick: () => socket.emit('play_again', { code: A.state.code, playerId: A.state.playerId }) }) : note('Waiting for the host.')
    ];
  };

  function remainingText(r) {
    if (!r.endsAt) return null;
    const ms = Math.max(0, r.endsAt - (Date.now() + O.skew));
    const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000);
    return `${m}:${String(s).padStart(2, '0')}`;
  }
  const fmtMs = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  setInterval(() => {
    // Chaos lock countdown; redraw once it unlocks
    const lb = document.getElementById('om-chaos-lock');
    const role = A.state.myRole;
    if (lb && role && role.chaosUnlockAt) {
      const left = role.chaosUnlockAt - (Date.now() + O.skew);
      if (left <= 0) A.render(); else lb.textContent = lb.dataset.label + fmtMs(left);
    }
    // Vote lock countdown (first 1:30 of questions)
    const vl = document.querySelectorAll('.om-vote-lock');
    const rr = A.state.room && A.state.room.round;
    if (vl.length && rr && rr.voteUnlockAt) {
      const left = rr.voteUnlockAt - (Date.now() + O.skew);
      if (left <= 0) A.render(); else vl.forEach(n => { n.textContent = n.dataset.label + fmtMs(left); });
    }
    const t = document.getElementById('om-timer');
    const r = A.state.room && A.state.room.round;
    if (t && r && r.game === 'offmap') t.textContent = remainingText(r);
  }, 500);

  function locationGrid(r, opts) {
    const grid = el('div', { class: 'om-grid' + (opts.guess ? ' guessing' : '') });
    r.locations.forEach(name => {
      const crossed = O.crossed.has(name);
      grid.appendChild(el('button', {
        class: 'om-loc' + (crossed ? ' crossed' : ''), text: name,
        onclick: () => {
          if (opts.guess) {
            if (!opts.noConfirm && !confirm(`Final answer: ${name}?`)) return;
            socket.emit('om_guess', { code: A.state.code, playerId: A.state.playerId, location: name });
            return;
          }
          if (crossed) O.crossed.delete(name); else O.crossed.add(name);
          A.render();
        }
      }));
    });
    return grid;
  }

  // Double Agent: buzz when chaos hands the Weasel role to someone new
  let lastWeasel = null;
  socket.on('your_role', (role) => {
    if (!role || role.game !== 'offmap') return;
    if (role.agent && lastWeasel && role.weaselId !== lastWeasel) { try { navigator.vibrate && navigator.vibrate([150, 80, 150, 80, 150]); } catch (e) { /* ignore */ } }
    lastWeasel = role.agent ? role.weaselId : null;
  });

  const PHASES = {};

  PHASES.reveal = (room, r, ctx) => {
    if (!A.state.myRole) return [note('Dealing locations\u2026')];
    return [el('div', { class: 'card-reveal' }, [
      A.buildPeekCard(),
      el('p', { text: 'Everyone shares one location except the Weasel. Don\u2019t say it out loud.' }),
      ctx.isHost ? hostBtn('Start Questions') : note('Waiting for the host to start.')
    ])];
  };

  PHASES.play = (room, r, ctx) => {
    const isSpy = A.state.myRole && A.state.myRole.spy;
    const out = [];
    const timer = remainingText(r);
    if (timer) out.push(el('div', { class: 'timer om-timer', id: 'om-timer', text: timer }));
    out.push(el('h2', { text: `${r.firstAskerName}${r.firstAskerId === ctx.me ? ' (you)' : ''} asks first.` }));
    if (r.chaosFired) out.push(el('div', { class: 'om-chaos-note', text: (r.chaosCount > 1 ? '\ud83c\udf00\ud83c\udf00 Chaos struck twice this round.' : '\ud83c\udf00 Chaos was used this round.') + ' Everything was re-dealt. Peek at your card again.' }));
    if (r.agentOn) out.push(el('div', { class: 'om-agent-note', text: A.state.myRole && A.state.myRole.agent ? `\ud83d\udd75\ufe0f You\u2019re the Double Agent. Protect ${A.state.myRole.weaselName}.` : '\ud83d\udd75\ufe0f A Double Agent is covering for the Weasel.' }));
    out.push(el('p', { text: 'Ask one player a question about the location. Whoever answers asks next. Too vague and you look like the Weasel; too specific and the Weasel figures it out.' }));
    if (isSpy && O.guessMode) {
      out.push(el('div', { class: 'om-guess-banner', text: 'Tap the location you think it is. One shot.' }));
      out.push(locationGrid(r, { guess: true }));
      out.push(el('button', { class: 'ghost', text: 'Cancel', onclick: () => { O.guessMode = false; A.render(); } }));
    } else {
      out.push(questionCard());
      out.push(el('div', { class: 'label-sm', text: `Possible locations (${r.locations.length}) \u2014 tap to cross off` }));
      out.push(locationGrid(r, {}));
      if (isSpy && A.state.myRole.noEarlyGuess) out.push(el('div', { class: 'om-chaos-note', text: '\ud83c\udf00 Chaos backfired: you\u2019re still the Weasel, so no early guess this round. Survive the vote.' }));
      else if (isSpy) out.push(el('button', { class: 'danger', text: 'I know where we are \u2014 Guess', onclick: () => { O.guessMode = true; A.render(); } }));
      const unlockIn = isSpy && A.state.myRole.chaosUnlockAt ? A.state.myRole.chaosUnlockAt - (Date.now() + O.skew) : 0;
      const stage = A.state.myRole.chaosStage || 1;
      const lockLabel = stage === 2 ? '\ud83d\udd12 Chaos #2 unlocks in ' : '\ud83d\udd12 Chaos unlocks in ';
      if (isSpy && A.state.myRole.canChaos && unlockIn > 0) {
        const lockBtn = el('button', { class: 'om-chaos-btn locked', id: 'om-chaos-lock', text: lockLabel + fmtMs(unlockIn) });
        lockBtn.dataset.label = lockLabel;
        lockBtn.disabled = true;
        out.push(lockBtn);
      } else if (isSpy && A.state.myRole.canChaos) out.push(el('button', {
        class: 'om-chaos-btn', text: stage === 2 ? '\ud83c\udf00 Cause Chaos #2' : '\ud83c\udf00 Cause Chaos',
        onclick: () => {
          const dl = A.state.myRole.chaosDelay;
          const when = dl === 0 ? 'at a random moment in the next 3\u201320 seconds' : 'in ' + (dl || 10) + ' seconds';
          const msg = stage === 2
            ? `Cause chaos #2? Everything gets re-dealt ${when}, and a vote can\u2019t stop it. The new Weasel is picked at random.`
            : `Cause chaos? Everything gets re-dealt ${when}, unless a vote opens first. The new Weasel is picked at random from everyone.`;
          if (!confirm(msg)) return;
          A.state.myRole.canChaos = false;
          socket.emit('om_chaos', { code: A.state.code, playerId: A.state.playerId });
          A.render();
        }
      }));
    }
    // Voting is locked for the first 1:30 of questions
    const voteLeft = r.voteUnlockAt ? r.voteUnlockAt - (Date.now() + O.skew) : 0;
    if (voteLeft > 0) {
      const lock = el('button', { class: 'om-request-btn om-vote-lock', text: '\ud83d\udd12 Voting opens in ' + fmtMs(voteLeft) });
      lock.dataset.label = '\ud83d\udd12 Voting opens in ';
      lock.disabled = true;
      out.push(el('div', { class: 'om-request' }, [lock, el('div', { class: 'om-request-count', text: 'Nobody can call a vote in the first 1:30.' })]));
      out.push(el('div', { class: 'spacer' }));
      return out;
    }
    // Anonymous vote request: majority of players opens voting
    const asked = !!O.requestedVote;
    out.push(el('div', { class: 'om-request' }, [
      el('button', {
        class: asked ? 'om-request-btn on' : 'om-request-btn',
        text: asked ? '\u2713 You asked for a vote (tap to take back)' : '\u270b Suspicious? Ask for a vote',
        onclick: () => { O.requestedVote = !asked; socket.emit('om_request_vote', { code: A.state.code, playerId: A.state.playerId, on: !asked }); A.render(); }
      }),
      el('div', { class: 'om-request-count', text: `${r.voteRequestCount} of ${r.voteRequestNeeded} needed. Nobody sees who asked.` })
    ]));
    out.push(el('div', { class: 'spacer' }));
    if (ctx.isHost) out.push(hostBtn('Call the Vote', isSpy && O.guessMode ? 'secondary' : 'primary'));
    return out;
  };

  PHASES.vote = (room, r, ctx) => {
    const voted = r.votedIds.includes(ctx.me);
    const grid = el('div', { class: 'vote-grid' });
    room.players.filter(p => p.id !== ctx.me).forEach(p => {
      grid.appendChild(el('div', {
        class: 'vote-option' + (O.vote === p.id ? ' selected' : ''),
        onclick: () => { O.vote = p.id; socket.emit('om_vote', { code: A.state.code, playerId: A.state.playerId, targetId: p.id }); A.render(); }
      }, [el('span', { text: p.name }), O.vote === p.id ? el('span', { class: 'count', text: 'Your vote' }) : null]));
    });
    return [
      el('h2', { text: 'Who is the Weasel?' }),
      el('p', { text: voted ? 'Vote cast. You can still change it until everyone has voted.' : 'Tap a player. A tie means the Weasel escapes.' }),
      grid,
      el('div', { class: 'progress-pill', text: `${r.votedIds.length}/${room.players.length} voted` }),
      el('div', { class: 'spacer' }),
      ctx.isHost ? hostBtn('Host: Tally Now', 'secondary') : null,
      ctx.isHost ? el('button', { class: 'ghost', text: '\u2190 Oops, back to questions', onclick: () => { if (confirm('Cancel the vote and go back to questions?')) socket.emit('om_cancel_vote', { code: A.state.code, playerId: A.state.playerId }); } }) : null
    ];
  };

  PHASES.spy_guess = (room, r, ctx) => {
    const isSpy = A.state.myRole && A.state.myRole.spy;
    const timer = el('div', { class: 'timer om-timer om-guess-timer', id: 'om-timer', text: remainingText(r) || '' });
    if (isSpy) return [
      timer,
      el('h2', { text: 'You\u2019ve been caught!' }),
      el('p', { text: 'Last chance: name the location to steal the win. 15 seconds. Go!' }),
      locationGrid(r, { guess: true, noConfirm: true })
    ];
    return [
      timer,
      el('h2', { text: `${r.accusedName} was the Weasel!` }),
      el('p', { text: 'They get 15 seconds to guess the location and steal the win. Count it down!' })
    ];
  };

  const REASONS = {
    tie: 'The vote tied. The Weasel slipped away.',
    wrong_vote: (res) => `You voted out ${res.accusedName}, who wasn\u2019t the Weasel.`,
    caught: (res) => `Weasel caught, and they guessed ${res.spyGuess}. Wrong.`,
    caught_but_guessed: 'Weasel caught, but they named the location and stole the win.',
    spy_called_it: 'The Weasel named the location before the vote.',
    spy_guessed_wrong: (res) => `The Weasel guessed ${res.spyGuess} and got it wrong.`,
    spy_left: 'The Weasel left the game.',
    no_crew: 'Not enough players left.',
    guess_timeout: 'Weasel caught, and they ran out of time to guess.'
  };

  PHASES.agent_vote = (room, r, ctx) => {
    const pre = r.pre;
    const reason = typeof REASONS[pre.reason] === 'function' ? REASONS[pre.reason](pre) : REASONS[pre.reason];
    const voted = (r.agentVotedIds || []).includes(ctx.me);
    const iAmAgent = A.state.myRole && A.state.myRole.agent;
    const grid = el('div', { class: 'vote-grid' });
    room.players.filter(p => p.id !== ctx.me && p.id !== pre.spyId).forEach(p => {
      grid.appendChild(el('div', {
        class: 'vote-option' + (O.agentVote === p.id ? ' selected' : ''),
        onclick: () => { O.agentVote = p.id; socket.emit('om_agent_vote', { code: A.state.code, playerId: A.state.playerId, targetId: p.id }); A.render(); }
      }, [el('span', { text: p.name }), O.agentVote === p.id ? el('span', { class: 'count', text: 'Your vote' }) : null]));
    });
    return [
      el('div', { class: 'result-banner ' + (pre.winner === 'spy' ? 'imp' : 'civ') }, [
        el('h2', { text: pre.winner === 'spy' ? 'The Weasel wins' : 'Crew wins' }),
        el('p', { style: 'margin-bottom:0', text: reason + ` The Weasel was ${pre.spyName}. Location: ${pre.location}.` })
      ]),
      el('h2', { text: '\ud83d\udd75\ufe0f Bonus: who was the Double Agent?' }),
      el('p', { text: iAmAgent ? 'Blend in one last time. Vote for someone else. Slip away for +2.' : 'Who was covering for the Weasel? Name them for +1. A tie means they slip away.' }),
      grid,
      el('div', { class: 'progress-pill', text: `${(r.agentVotedIds || []).length}/${room.players.length} voted` + (voted ? ' \u00b7 you can change yours' : '') }),
      el('div', { class: 'spacer' }),
      ctx.isHost ? hostBtn('Host: Reveal now', 'secondary') : null
    ];
  };

  PHASES.results = (room, r, ctx) => {
    const res = r.result;
    const ag = res.agent;
    const agentBox = ag ? el('div', { class: 'om-agent-result ' + (ag.caught ? 'caught' : 'free') }, [
      el('div', { class: 'label-sm', text: '\ud83d\udd75\ufe0f The Double Agent' }),
      el('div', { class: 'om-answer-loc', text: ag.name + (ag.id === ctx.me ? ' (you)' : '') }),
      el('div', { text: ag.left ? 'They left before the reveal.' : ag.skipped ? '' : ag.caught ? 'Caught! +1 to: ' + (ag.spottedNames.join(', ') || 'nobody') : 'Slipped away. +2 for the Double Agent.' + (ag.spottedNames.length ? ' (Spotted by ' + ag.spottedNames.join(', ') + ')' : '') }),
      ag.counts && Object.keys(ag.counts).length ? el('div', { class: 'muted', text: 'Votes: ' + Object.entries(ag.counts).sort((a, b) => b[1] - a[1]).map(([id, n]) => (res.roles.find(x => x.id === id) || {}).name + ' ' + n).join(' \u00b7 ') }) : null
    ]) : null;
    const reason = typeof REASONS[res.reason] === 'function' ? REASONS[res.reason](res) : REASONS[res.reason];
    const spyWon = res.winner === 'spy';
    const list = el('div', { class: 'role-reveal-list' });
    res.roles.forEach(p => list.appendChild(el('div', { class: 'role-reveal-row' }, [
      el('span', { text: p.name + (p.votes ? ` \xb7 ${p.votes} vote${p.votes === 1 ? '' : 's'}` : '') }),
      el('span', { class: 'tag ' + (p.id === res.spyId || (res.agent && p.id === res.agent.id) ? 'imposter' : 'civilian'), text: p.job })
    ])));
    return [
      el('div', { class: 'result-banner ' + (spyWon ? 'imp' : 'civ') }, [
        el('h2', { text: spyWon ? 'The Weasel wins' : 'Crew wins' }),
        el('p', { style: 'margin-bottom:0', text: reason })
      ]),
      svgBox(WEASEL_SVG, 'w-final-logo om-final-logo'),
      res.chaosBlocked ? el('div', { class: 'om-chaos-note', text: '\ud83c\udf00 The Weasel tried to cause chaos, but the vote got there first.' }) : null,
      res.decoyLocation ? el('div', { class: 'om-chaos-note', text: `\ud83c\udfad Decoy mode: the Weasel thought they were at ${res.decoyLocation}.` }) : null,
      el('div', { class: 'om-answer' }, [
        el('div', { class: 'label-sm', text: 'The location was' }),
        el('div', { class: 'om-answer-loc', text: res.location }),
        el('div', { class: 'muted', text: `The Weasel: ${res.spyName}${res.spyId === ctx.me ? ' (you)' : ''}` })
      ]),
      agentBox,
      list,
      el('div', { class: 'spacer' }),
      ctx.isHost
        ? el('button', { class: 'primary', text: 'Back to Lobby', onclick: () => socket.emit('play_again', { code: A.state.code, playerId: A.state.playerId }) })
        : note('Waiting for the host.')
    ];
  };

  A.VIEWS.offmap = function () {
    const room = A.state.room;
    const r = room && room.round;
    if (!r) return;
    const me = A.state.playerId;
    const ctx = { me, isHost: room.hostId === me };
    if (r.serverNow !== O.lastServerNow) { O.lastServerNow = r.serverNow; O.skew = r.serverNow - Date.now(); }
    if (r.chaosAt && r.chaosAt !== O.chaosAt) {
      const first = O.chaosAt === null && O.key === '';
      O.chaosAt = r.chaosAt;
      O.crossed = new Set(); O.vote = null; O.guessMode = false; O.requestedVote = false;
      if (!first) chaosAlert();
    }
    if (r.reshuffleAt && r.reshuffleAt !== O.reshuffleAt) {
      const first = O.reshuffleAt === undefined && O.key === '';
      O.reshuffleAt = r.reshuffleAt;
      O.crossed = new Set(); M.suspect = null; M.loc = null;
      if (!first) reshuffleAlert();
    }
    if (r.phase !== O.key) {
      if ((r.phase === 'vote' || r.phase === 'mole_vote') && O.key === 'play') voteAlert();
      if (r.phase === 'reveal') { O.crossed = new Set(); O.chaosAt = null; }
      if (r.phase === 'vote') O.vote = null;
      if (r.phase === 'agent_vote' || r.phase === 'reveal') O.agentVote = null;
      O.requestedVote = false;
      O.guessMode = false;
      O.key = r.phase;
    }
    if (r.mode === 'mole' && M.key !== r.phase + ':' + r.roundNum) { M.key = r.phase + ':' + r.roundNum; M.suspect = null; M.loc = null; }
    const table = r.mode === 'mole' ? MOLE : PHASES;
    const container = el('div', { class: 'screen' }, [A.brand(), ...(table[r.phase] || (() => []))(room, r, ctx)]);
    A.root.appendChild(container);
    if (r.phase !== 'results' && r.phase !== 'reveal') A.appendPeekFab(container);
  };
})();
