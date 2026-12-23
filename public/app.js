(function () {
  const socket = io();
  const root = document.getElementById('app');

  let state = {
    view: 'home', // home | host-name | join-name | lobby | reveal | order | discuss | vote | results
    code: null,
    playerId: null,
    isHost: false,
    room: null, // last room_update payload
    myRole: null, // {role, word, category}
    peeking: false,
    peekModalOpen: false,
    error: '',
    voteTarget: null,
    me: null, // signed-in Google player {email, name, theme, admin}
    googleClientId: null
  };

  // ---- persistence for reconnect ----
  function saveSession() {
    if (state.code && state.playerId) {
      localStorage.setItem('undercover_session', JSON.stringify({ code: state.code, playerId: state.playerId }));
    }
  }
  function clearSession() { localStorage.removeItem('undercover_session'); }

  // Personal background: preassigned to the signed-in Google account. Guests get the default look.
  const TK = window.ThemeKit;
  let appliedTheme = null;
  function applyNameTheme(force) {
    let t = state.me && state.me.theme;
    if (t && TK && TK.LEGACY[t]) t = TK.LEGACY[t];
    const c = t && TK ? TK.css(t) : null;
    if (!c) t = null;
    if (t === appliedTheme && !force) return;
    appliedTheme = t;
    const b = document.body;
    if (c) { b.dataset.theme = t; b.style.backgroundImage = c.backgroundImage; b.style.backgroundSize = c.backgroundSize; }
    else { delete b.dataset.theme; b.style.backgroundImage = ''; b.style.backgroundSize = ''; }
  }
  function themeLabel(id) { const t = TK && TK.byId[id]; return t ? (t.group === 'NFL' || t.group === 'NHL' ? t.group + ' \u00b7 ' : '') + t.label : 'Default'; }
  // Tile grid of backgrounds. onPick(id|null)
  function themeGallery(current, onPick) {
    if (!state.themeTab) state.themeTab = (TK.byId[current] && TK.byId[current].group) || 'NFL';
    const tabs = el('div', { class: 'diff-tabs theme-tabs' });
    TK.GROUPS.forEach(g => tabs.appendChild(el('button', { class: g === state.themeTab ? 'active' : '', text: g, onclick: () => { state.themeTab = g; render(); } })));
    const grid = el('div', { class: 'theme-grid' });
    const tileFor = (id, label) => {
      const sw = el('div', { class: 'theme-swatch' });
      const c = id ? TK.css(id, 60) : null;
      if (c) { sw.style.backgroundImage = c.backgroundImage; sw.style.backgroundSize = c.backgroundSize; }
      return el('button', { class: 'theme-tile' + ((current || null) === id ? ' on' : ''), onclick: () => onPick(id) }, [sw, el('div', { class: 'theme-name', text: label })]);
    };
    if (state.themeTab === 'Colours') grid.appendChild(tileFor(null, 'Default (dark)'));
    TK.THEMES.filter(t => t.group === state.themeTab).forEach(t => grid.appendChild(tileFor(t.id, t.label)));
    return [tabs, grid];
  }

  // ---- Google sign-in ----
  let gisLoaded = false;
  function loadGoogle() {
    if (!state.googleClientId || gisLoaded) return;
    gisLoaded = 'loading';
    const sc = document.createElement('script');
    sc.src = 'https://accounts.google.com/gsi/client'; sc.async = true;
    sc.onload = () => {
      try {
        google.accounts.id.initialize({ client_id: state.googleClientId, ux_mode: 'redirect', login_uri: location.origin + '/auth/google' });
        gisLoaded = true; render();
      } catch (e) { gisLoaded = false; }
    };
    sc.onerror = () => { gisLoaded = false; };
    document.head.appendChild(sc);
  }
  function googleButton() {
    const box = el('div', { class: 'gsi-box' });
    if (gisLoaded === true && window.google) {
      try { google.accounts.id.renderButton(box, { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with', width: 300 }); } catch (e) { /* ignore */ }
    } else box.appendChild(el('p', { class: 'center-note', text: 'Loading Google sign-in\u2026' }));
    return box;
  }
  async function loadMe() {
    try {
      const [cfg, me] = await Promise.all([fetch('/api/config').then(r => r.json()), fetch('/api/me', { cache: 'no-store' }).then(r => r.json())]);
      state.googleClientId = cfg.googleClientId; state.me = me.user;
    } catch (e) { /* offline: stay guest */ }
    const q = new URLSearchParams(location.search).get('signin');
    if (q) {
      if (q === 'failed') state.error = 'Google sign-in didn\u2019t work. Try again, or play as a guest.';
      history.replaceState(null, '', '/');
    }
    if (!state.me) loadGoogle();
    render();
  }

  function render() {
    try { applyNameTheme(); } catch (e) { /* cosmetic only */ }
    const y = window.scrollY;
    const focusedId = document.activeElement && document.activeElement.id;
    try {
      // A game screen can update itself in place (e.g. to keep the keyboard up while typing)
      if (VIEWS[state.view] && VIEWS[state.view].update && VIEWS[state.view].update()) return;
    } catch (e) { /* fall through to a full redraw */ }
    root.innerHTML = '';
    try {
      if (!VIEWS[state.view]) {
        if (state.code && document.readyState === 'loading') {
          // Game screens are still loading; draw once every script has run.
          root.appendChild(el('div', { class: 'screen' }, [el('p', { class: 'center-note', text: 'Loading\u2026' })]));
          if (!render.waiting) { render.waiting = true; document.addEventListener('DOMContentLoaded', () => { render.waiting = false; render(); }); }
          return;
        }
        if (state.code) throw new Error('No screen for view "' + state.view + '" (app may be out of date)');
        VIEWS.home();
      } else VIEWS[state.view]();
    } catch (err) {
      reportError(err, 'render:' + state.view);
      root.innerHTML = '';
      root.appendChild(el('div', { class: 'screen' }, [
        el('h2', { text: 'Something went wrong on this screen.' }),
        el('p', { text: 'You\u2019re still in the game. Tap below to reload and rejoin.' }),
        el('button', { class: 'primary', text: 'Reload', onclick: () => location.reload() })
      ]));
      return;
    }
    window.scrollTo(0, y);
    if (focusedId) {
      const f = document.getElementById(focusedId);
      if (f) { f.focus(); if (f.value !== undefined && f.setSelectionRange && f.type === 'text') { const n = f.value.length; f.setSelectionRange(n, n); } }
    }
  }

  const GAME_LABELS = { undercover: 'UNDERCOVER', offmap: 'THE WEASEL', clue: 'CLUE', target: 'HIT THE NUMBER', werewolf: 'WEREWOLF', calledshot: 'CALLED SHOT', codenames: 'CODENAMES', coup: 'COUP', liarsdice: 'LIAR\'S DICE', scatter: 'SCATTERGORIES', lying: 'LYING C*NT', sketchy: 'SKETCHY' };
  const GAME_NAMES = { undercover: 'Undercover', offmap: 'The Weasel', clue: 'Clue', target: 'Hit the Number', werewolf: 'Werewolf', calledshot: 'Called Shot', codenames: 'Codenames', coup: 'Coup', liarsdice: 'Liar\'s Dice', scatter: 'Scattergories', lying: 'Lying C*nt', sketchy: 'Sketchy' };
  const currentGame = () => (state.room && state.room.settings && state.room.settings.game) || 'undercover';

  function el(tag, attrs = {}, children = []) {
    const e = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => {
      if (v === null || v === undefined) return;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    });
    (Array.isArray(children) ? children : [children]).forEach(c => {
      if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return e;
  }

  function buildPeekCard() {
    const role = state.myRole;
    if (role && role.game === 'offmap' && window.App.buildOffmapCard) return window.App.buildOffmapCard(role);
    if (role && role.game === 'target' && window.App.buildTargetCard) return window.App.buildTargetCard(role);
    if (role && role.game === 'werewolf' && window.App.buildWerewolfCard) return window.App.buildWerewolfCard(role);
    const card = el('div', { class: 'card' });
    const lamp = el('div', { class: 'lamp' });
    const hint = el('div', { class: 'hint', text: 'Press and hold to peek' });

    const blank = el('div', { class: 'content blank' }, [
      el('div', { class: 'role-word', text: '?' })
    ]);

    let roleLabel = 'CIVILIAN';
    let wordDisplay = role.word || '';
    if (role.role === 'imposter') roleLabel = 'IMPOSTER';
    if (role.role === 'mrwhite') { roleLabel = 'MR. WHITE'; wordDisplay = 'No word \u2014 bluff your way through'; }

    const secret = el('div', { class: 'content secret' }, [
      el('div', { class: 'role-label', text: roleLabel }),
      el('div', { class: 'role-word', text: wordDisplay }),
      el('div', { class: 'category-tag', text: 'Category: ' + role.category })
    ]);

    card.appendChild(lamp);
    card.appendChild(hint);
    card.appendChild(blank);
    card.appendChild(secret);

    const startPeek = (e) => { e.preventDefault(); card.classList.add('peeking'); hint.textContent = 'Release to hide'; };
    const endPeek = () => { card.classList.remove('peeking'); hint.textContent = 'Press and hold to peek'; };
    card.addEventListener('touchstart', startPeek, { passive: false });
    card.addEventListener('touchend', endPeek);
    card.addEventListener('mousedown', startPeek);
    card.addEventListener('mouseup', endPeek);
    card.addEventListener('mouseleave', endPeek);
    return card;
  }

  function appendPeekFab(container) {
    if (!state.myRole) return;
    container.classList.add('has-fab');
    container.appendChild(el('button', {
      class: 'peek-fab', text: state.myRole.game ? 'My Role' : 'My Word',
      onclick: () => { state.peekModalOpen = true; render(); }
    }));
    if (state.peekModalOpen) {
      const overlay = el('div', { class: 'peek-overlay', onclick: (e) => { if (e.target === overlay) { state.peekModalOpen = false; render(); } } });
      const modal = el('div', { class: 'peek-modal' }, [
        buildPeekCard(),
        el('button', { class: 'secondary small', text: 'Close', onclick: () => { state.peekModalOpen = false; render(); } })
      ]);
      overlay.appendChild(modal);
      container.appendChild(overlay);
    }
  }

  function brand() {
    const dot = el('div', { class: 'dot' });
    const label = el('span', { text: state.code ? GAME_LABELS[currentGame()] : 'OFFICE SHENANIGANS' });
    if (state.code && currentGame() !== 'undercover') dot.classList.add(currentGame());
    if (!state.code) {
      return el('div', { class: 'brand' }, [dot, label]);
    }
    const isHost = state.room && state.room.hostId === state.playerId;
    const actionBtn = el('button', {
      class: 'leave-btn', text: isHost ? 'End Game' : 'Leave',
      onclick: () => leaveOrEndGame(isHost)
    });
    const helpBtn = el('button', { class: 'leave-btn help-btn', text: '?', 'aria-label': 'How to play', onclick: () => showHelp(currentGame()) });
    const inGame = state.room && state.room.phase !== 'lobby';
    const playersBtn = isHost && inGame ? el('button', { class: 'leave-btn help-btn', text: '\ud83d\udc65', 'aria-label': 'Players', onclick: () => showPlayers() }) : null;
    const statsBtn = el('button', { class: 'leave-btn help-btn', text: '\ud83c\udfc6', 'aria-label': 'Leaderboard', onclick: () => App.openLeaderboard && App.openLeaderboard() });
    return el('div', { class: 'brand' }, [dot, label, el('div', { class: 'brand-spacer' }), playersBtn, statsBtn, helpBtn, actionBtn]);
  }

  function showHelp(selected) {
    if (window.App.showHelp) window.App.showHelp(Object.keys(GAME_NAMES), selected);
  }

  function leaveOrEndGame(isHost) {
    if (isHost) {
      if (!confirm('End the game for everyone?')) return;
      socket.emit('end_game', { code: state.code, playerId: state.playerId });
      goHome();
    } else {
      if (!confirm('Leave this game?')) return;
      socket.emit('leave_room', { code: state.code, playerId: state.playerId }, () => {});
      goHome();
    }
  }

  // Send client-side errors to the server log so bugs on real phones can be diagnosed.
  function reportError(err, where) {
    try {
      socket.emit('client_error', {
        where, message: String(err && err.message || err), stack: String(err && err.stack || '').slice(0, 800),
        view: state.view, game: state.room && state.room.round && state.room.round.game,
        phase: state.room && state.room.round && state.room.round.phase, ua: navigator.userAgent
      });
    } catch (e) { /* ignore */ }
  }
  window.addEventListener('error', (e) => reportError(e.error || e.message, 'window'));
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason, 'promise'));

  function kickPlayer(p) {
    if (!confirm(`Remove ${p.name} from the room?`)) return;
    socket.emit('kick_player', { code: state.code, playerId: state.playerId, targetId: p.id });
    const o = document.querySelector('.players-overlay'); if (o) o.remove();
  }
  // Host-only list of players during a game, to remove someone who went inactive.
  function showPlayers() {
    const room = state.room; if (!room) return;
    const overlay = el('div', { class: 'peek-overlay players-overlay', onclick: (e) => { if (e.target === overlay) overlay.remove(); } });
    const list = el('div', { class: 'player-list' });
    room.players.forEach(p => list.appendChild(el('div', { class: 'player-row' + (p.connected ? '' : ' offline') }, [
      el('div', { class: 'name' + (p.pid ? ' has-stats' : ''), onclick: () => { if (p.pid && App.openPlayerStats) App.openPlayerStats(p.pid, p.name); } }, [el('span', { class: 'status-dot' }), p.name + (p.id === state.playerId ? ' (you)' : '') + (p.connected ? '' : ' \u00b7 offline') + (p.pid ? ' \ud83d\udcca' : '')]),
      p.id === state.playerId ? el('span', { class: 'badge', text: 'HOST' }) : el('button', { class: 'kick-btn', text: 'Remove', onclick: () => kickPlayer(p) })
    ])));
    overlay.appendChild(el('div', { class: 'peek-modal players-modal' }, [
      el('h2', { text: 'Players' }),
      el('p', { class: 'sub', text: 'Remove someone who went inactive. The game carries on without them.' }),
      list,
      el('button', { class: 'ghost', text: 'Close', onclick: () => overlay.remove() })
    ]));
    document.body.appendChild(overlay);
  }
  socket.on('kicked', ({ code }) => {
    if (code !== state.code) return;
    goHome();
    state.error = 'The host removed you from the room.';
    render();
  });

  function goHome() {
    clearSession();
    state.code = null; state.playerId = null; state.isHost = false;
    state.room = null; state.myRole = null; state.peekModalOpen = false;
    state.view = 'home';
    render();
  }

  function screen(children, opts = {}) {
    const s = el('div', { class: 'screen' }, children);
    root.appendChild(s);
  }

  // ---------------- VIEWS ----------------

  const VIEWS = {};

  VIEWS.home = function () {
    const me = state.me;
    const actions = me ? [
      el('button', { class: 'primary', text: 'Host a Game', onclick: () => createRoom(me.name) }),
      el('button', { class: 'secondary', text: 'Join a Game', onclick: () => { state.view = 'join-name'; state.error = ''; render(); } }),
      el('button', { class: 'ghost', text: '\ud83c\udfc6 Leaderboard', onclick: () => App.openLeaderboard && App.openLeaderboard() }),
      el('button', { class: 'ghost', text: 'How to play', onclick: () => showHelp() })
    ] : [
      el('button', { class: 'primary', text: 'Host a Game', onclick: () => { state.view = 'host-name'; state.error = ''; render(); } }),
      el('button', { class: 'secondary', text: 'Join a Game', onclick: () => { state.view = 'join-name'; state.error = ''; render(); } }),
      el('button', { class: 'ghost', text: '\ud83c\udfc6 Leaderboard', onclick: () => App.openLeaderboard && App.openLeaderboard() }),
      el('button', { class: 'ghost', text: 'How to play', onclick: () => showHelp() })
    ];
    screen([
      brand(),
      el('h1', { text: me ? 'Hey ' + me.name + '.' : 'Trust no one.' }),
      el('p', { text: '12 games: Undercover, The Weasel, Clue, Werewolf, Codenames, Coup, Liar\'s Dice, Scattergories, Lying C*nt, Sketchy, Hit the Number and Called Shot. Host picks in the lobby. Everyone plays from their own phone.' }),
      me ? el('div', { class: 'account-bar' }, [
        el('span', { text: 'Signed in as ' + me.email }),
        el('button', { class: 'ghost small', text: 'Profile', onclick: () => { state.view = 'profile'; state.error = ''; render(); } })
      ]) : null,
      !me && state.googleClientId ? el('div', { class: 'signin-block' }, [
        googleButton(),
        el('p', { class: 'center-note', text: 'Sign in to keep your name and your background. Or just play as a guest below.' }),
        el('a', { class: 'privacy-link', href: '/privacy.html', text: 'Privacy' })
      ]) : null,
      el('div', { class: 'error-text', text: state.error }),
      el('div', { class: 'stack top' }, actions)
    ]);
  };

  function createRoom(name) {
    socket.emit('create_room', { name }, (res) => {
      if (!res.ok) { state.error = res.error; render(); return; }
      state.code = res.code; state.playerId = res.playerId; state.isHost = true;
      saveSession(); state.view = 'lobby'; state.error = ''; render();
    });
  }

  VIEWS.profile = function () {
    const me = state.me;
    if (!me) { state.view = 'home'; VIEWS.home(); return; }
    const input = el('input', { type: 'text', id: 'profile-name', maxlength: '20', placeholder: 'Display name' });
    input.value = me.name;
    screen([
      brand(),
      el('h2', { text: 'Your profile' }),
      el('p', { class: 'sub', text: me.email }),
      el('div', { class: 'label', text: 'Display name' }),
      input,
      el('button', {
        class: 'primary', text: 'Save name', onclick: async () => {
          const r = await fetch('/api/me', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: input.value }) }).then(x => x.json()).catch(() => ({ error: 'Couldn\u2019t save' }));
          if (r.error) { state.error = r.error; render(); return; }
          state.me = r.user; state.error = 'Saved \u2713'; render();
        }
      }),
      el('div', { class: 'error-text', text: state.error }),
      el('div', { class: 'label', style: 'margin-top:18px', text: 'Background' }),
      el('div', { class: 'theme-current', text: 'Now: ' + themeLabel(me.theme) + '. Tap one to switch.' }),
      ...themeGallery(me.theme, async (id) => {
        const prev = state.me.theme;
        state.me.theme = id; applyNameTheme(); render();
        const r = await fetch('/api/me', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ theme: id }) }).then(x => x.json()).catch(() => ({ error: 'x' }));
        if (r.error) { state.me.theme = prev; applyNameTheme(); state.error = 'Couldn\u2019t save background'; render(); }
      }),
      el('div', { class: 'label', style: 'margin-top:18px', text: '\ud83d\udcca My stats' }),
      window.App && window.App.myStatsBlock ? window.App.myStatsBlock() : null,
      el('div', { class: 'stack top' }, [
        el('button', { class: 'secondary', text: '\ud83c\udfc6 Leaderboard', onclick: () => App.openLeaderboard && App.openLeaderboard() }),
        me.admin ? el('button', { class: 'secondary', text: 'Assign backgrounds (admin)', onclick: () => { state.view = 'admin'; state.error = ''; render(); } }) : null,
        el('button', {
          class: 'ghost', text: 'Sign out', onclick: async () => {
            await fetch('/auth/logout', { method: 'POST' }).catch(() => {});
            try { if (window.google) google.accounts.id.disableAutoSelect(); } catch (e) { /* ignore */ }
            location.href = '/';
          }
        }),
        el('button', { class: 'ghost', text: 'Back', onclick: () => { state.view = 'home'; state.error = ''; render(); } })
      ])
    ]);
  };

  VIEWS.admin = function () {
    const box = el('div', { class: 'admin-list' }, [el('p', { class: 'center-note', text: 'Loading\u2026' })]);
    screen([
      brand(),
      el('h2', { text: 'Assign backgrounds' }),
      el('p', { class: 'sub', text: 'Players show up here after they sign in once. They can still change theirs in Profile.' }),
      box,
      el('div', { class: 'stack top' }, [el('button', { class: 'ghost', text: 'Back', onclick: () => { state.view = 'profile'; render(); } })])
    ]);
    fetch('/api/admin/players', { cache: 'no-store' }).then(r => r.json()).then(d => {
      box.innerHTML = '';
      if (d.error) { box.appendChild(el('p', { class: 'error-text', text: d.error })); return; }
      d.players.forEach(p => {
        const sel = el('select', { class: 'admin-theme' });
        const cur = (p.theme && TK.LEGACY[p.theme]) || p.theme || '';
        const def = el('option', { value: '', text: 'Default' }); if (!cur) def.selected = true; sel.appendChild(def);
        TK.GROUPS.forEach(g => {
          const og = document.createElement('optgroup'); og.label = g;
          TK.THEMES.filter(t => t.group === g).forEach(t => { const o = el('option', { value: t.id, text: t.label }); if (cur === t.id) o.selected = true; og.appendChild(o); });
          sel.appendChild(og);
        });
        sel.addEventListener('change', async () => {
          await fetch('/api/admin/theme', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: p.email, theme: sel.value }) });
          if (state.me && p.email === state.me.email) { state.me.theme = sel.value || null; applyNameTheme(); }
          sel.blur();
        });
        box.appendChild(el('div', { class: 'admin-row' }, [el('div', {}, [el('div', { class: 'admin-name', text: p.display_name }), el('div', { class: 'sub', text: p.email })]), sel]));
      });
    }).catch(() => { box.innerHTML = ''; box.appendChild(el('p', { class: 'error-text', text: 'Couldn\u2019t load players.' })); });
  };

  VIEWS['host-name'] = function () {
    const input = el('input', { type: 'text', placeholder: 'Your name', maxlength: '20' });
    screen([
      brand(),
      el('h2', { text: 'Host a game' }),
      el('p', { text: 'Pick a name. You will control the game from this device.' }),
      input,
      el('div', { class: 'error-text', text: state.error }),
      el('div', { class: 'stack top' }, [
        el('button', {
          class: 'primary', text: 'Create Room', onclick: () => {
            const name = input.value.trim();
            if (!name) { state.error = 'Enter a name'; render(); return; }
            socket.emit('create_room', { name }, (res) => {
              if (!res.ok) { state.error = res.error; render(); return; }
              state.code = res.code; state.playerId = res.playerId; state.isHost = true;
              saveSession(); state.view = 'lobby'; state.error = ''; render();
            });
          }
        }),
        el('button', { class: 'ghost', text: 'Back', onclick: () => { state.view = 'home'; render(); } })
      ])
    ]);
  };

  VIEWS['join-name'] = function () {
    const codeInput = el('input', { type: 'text', class: 'code', placeholder: 'CODE', maxlength: '5' });
    const nameInput = el('input', { type: 'text', placeholder: 'Your name', maxlength: '20' });
    if (state.me) nameInput.value = state.me.name;
    screen([
      brand(),
      el('h2', { text: 'Join a game' }),
      el('p', { text: state.me ? 'Enter the room code. You\u2019ll join as ' + state.me.name + '.' : 'Enter the room code shown on the host\u2019s screen.' }),
      codeInput, state.me ? null : nameInput,
      el('div', { class: 'error-text', text: state.error }),
      el('div', { class: 'stack top' }, [
        el('button', {
          class: 'primary', text: 'Join Room', onclick: () => {
            const code = codeInput.value.trim();
            const name = nameInput.value.trim();
            if (!code || !name) { state.error = 'Enter code and name'; render(); return; }
            socket.emit('join_room', { code, name }, (res) => {
              if (!res.ok) { state.error = res.error; render(); return; }
              state.code = res.code; state.playerId = res.playerId; state.isHost = false;
              saveSession(); state.view = 'lobby'; state.error = ''; render();
            });
          }
        }),
        el('button', { class: 'ghost', text: 'Back', onclick: () => { state.view = 'home'; render(); } })
      ])
    ]);
  };

  VIEWS.lobby = function () {
    const room = state.room;
    if (!room) { screen([brand(), el('p', { text: 'Connecting\u2026' })]); return; }
    const isHost = room.hostId === state.playerId;
    const maxImposters = Math.max(1, Math.floor(room.players.length / 3));

    const children = [
      brand(),
      el('h2', { text: 'Lobby' }),
      el('div', { class: 'room-code', text: room.code }),
      el('p', { text: isHost ? 'Share this code. Everyone joins on their own phone.' : 'Waiting for the host to start the game.' })
    ];

    const list = el('div', { class: 'player-list' });
    room.players.forEach(p => {
      const row = el('div', { class: 'player-row' + (p.connected ? '' : ' offline') }, [
        el('div', { class: 'name' + (p.pid ? ' has-stats' : ''), onclick: () => { if (p.pid && App.openPlayerStats) App.openPlayerStats(p.pid, p.name); } }, [
          el('span', { class: 'status-dot' }),
          p.name + (p.id === state.playerId ? ' (you)' : '') + (p.pid ? ' \ud83d\udcca' : '')
        ]),
        p.id === room.hostId ? el('span', { class: 'badge', text: 'HOST' })
          : isHost ? el('button', { class: 'kick-btn', text: 'Remove', onclick: () => kickPlayer(p) }) : null
      ]);
      list.appendChild(row);
    });
    children.push(list);

    const game = currentGame();
    const minPlayers = game === 'werewolf' ? 5 : (game === 'codenames' || game === 'sketchy') ? 4 : (game === 'calledshot' || game === 'coup' || game === 'liarsdice' || game === 'scatter') ? 2 : 3;
    const startBtn = (label) => el('div', { class: 'stack top' }, [
      room.players.length < minPlayers ? el('p', { text: `Need at least ${minPlayers} players to start.` }) : null,
      el('button', {
        class: 'primary', id: 'start-btn', text: label,
        onclick: () => socket.emit('start_game', { code: state.code, playerId: state.playerId }, (res) => {
          if (res && !res.ok) { state.error = res.error; render(); }
        })
      }),
      el('div', { class: 'error-text', text: state.error })
    ]);

    if (isHost) {
      const s = room.settings;
      const gameTabs = el('div', { class: 'diff-tabs game-tabs' });
      Object.entries(GAME_NAMES).forEach(([g, label]) => {
        gameTabs.appendChild(el('button', { class: g === game ? 'active' : '', text: label, onclick: () => updateSettings({ game: g }) }));
      });
      children.push(el('div', { class: 'settings-row' }, [el('div', {}, [el('div', { class: 'label', text: 'Game' })])]));
      children.push(gameTabs);
    } else {
      children.push(el('p', { class: 'center-note', text: 'Game: ' + GAME_NAMES[game] }));
    }
    children.push(el('button', { class: 'ghost small help-link', text: `How to play ${GAME_NAMES[game]}`, onclick: () => showHelp(game) }));

    if (isHost && game === 'codenames') {
      children.push(el('p', { class: 'center-note', text: '4+ players. You\u2019ll pick teams and Spymasters on the next screen.' }));
      children.push(startBtn('Set up Codenames'));
    } else if (isHost && game === 'coup') {
      children.push(el('p', { class: 'center-note', text: '2\u20136 players (best with 4\u20135). Everyone starts with 2 secret cards and 2 coins.' }));
      if (room.players.length > 6) children.push(el('p', { class: 'error-text', text: 'Coup supports up to 6 players.' }));
      children.push(startBtn('Start Coup'));
    } else if (isHost && game === 'lying') {
      const lc = room.settings.lying || { timer: 0 };
      const set = (patch) => updateSettings({ lying: { ...lc, ...patch } });
      children.push(el('div', { class: 'settings-row' }, [el('div', {}, [el('div', { class: 'label', text: 'Discussion timer' }), el('div', { class: 'sub', text: 'Vote opens automatically. Off = host opens it.' })])]));
      const tt = el('div', { class: 'diff-tabs' });
      [[0, 'Off'], [60, '1:00'], [120, '2:00'], [180, '3:00'], [300, '5:00']].forEach(([v, t]) => tt.appendChild(el('button', { class: (lc.timer || 0) === v ? 'active' : '', text: t, onclick: () => set({ timer: v }) })));
      children.push(tt);
      children.push(el('div', { style: 'height:12px' }));
      children.push(startBtn('Start Lying C*nt'));
    } else if (isHost && game === 'sketchy') {
      const sk = room.settings.sketchy || { laps: 2 };
      children.push(el('div', { class: 'settings-row' }, [el('div', {}, [el('div', { class: 'label', text: 'Laps' }), el('div', { class: 'sub', text: 'How many times around the table. One stroke each per lap.' })])]));
      const lt = el('div', { class: 'diff-tabs' });
      [1, 2, 3].forEach(v => lt.appendChild(el('button', { class: (sk.laps || 2) === v ? 'active' : '', text: v + (v === 1 ? ' lap' : ' laps'), onclick: () => updateSettings({ sketchy: { ...sk, laps: v } }) })));
      children.push(lt);
      children.push(el('p', { class: 'center-note', text: '4\u201310 players.' }));
      if (room.players.length > 10) children.push(el('p', { class: 'error-text', text: 'Sketchy supports up to 10 players.' }));
      children.push(startBtn('Start Sketchy'));
    } else if (isHost && game === 'scatter') {
      const sc = room.settings.scatter || { rounds: 3, time: 180 };
      const set = (patch) => updateSettings({ scatter: { ...sc, ...patch } });
      children.push(el('div', { class: 'settings-row' }, [
        el('div', {}, [el('div', { class: 'label', text: 'Rounds' }), el('div', { class: 'sub', text: 'New letter + 10 categories each round' })]),
        el('div', { class: 'stepper' }, [
          el('button', { class: 'secondary small', text: '\u2212', onclick: () => set({ rounds: Math.max(1, sc.rounds - 1) }) }),
          el('span', { class: 'val', text: sc.rounds }),
          el('button', { class: 'secondary small', text: '+', onclick: () => set({ rounds: Math.min(5, sc.rounds + 1) }) })
        ])
      ]));
      const mmss = (t) => Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
      const step = (d) => set({ time: Math.min(600, Math.max(30, sc.time + d)) });
      children.push(el('div', { class: 'settings-row' }, [el('div', {}, [el('div', { class: 'label', text: 'Writing time' }), el('div', { class: 'sub', text: 'Anything from 0:30 to 10:00' })])]));
      children.push(el('div', { class: 'settings-row sc-time-row' }, [
        el('div', { class: 'stepper sc-time' }, [
          el('button', { class: 'secondary small', text: '\u221230s', onclick: () => step(-30) }),
          el('button', { class: 'secondary small', text: '\u2212', onclick: () => step(-15) }),
          el('span', { class: 'val', text: mmss(sc.time) }),
          el('button', { class: 'secondary small', text: '+', onclick: () => step(15) }),
          el('button', { class: 'secondary small', text: '+30s', onclick: () => step(30) })
        ])
      ]));
      children.push(el('div', { style: 'height:12px' }));
      children.push(startBtn('Start Scattergories'));
    } else if (isHost && game === 'liarsdice') {
      const ld = room.settings.liarsdice || { dice: 5, wild: true };
      const set = (patch) => updateSettings({ liarsdice: { ...ld, ...patch } });
      children.push(el('div', { class: 'settings-row' }, [
        el('div', {}, [el('div', { class: 'label', text: 'Dice each' }), el('div', { class: 'sub', text: 'Fewer dice = shorter game' })]),
        el('div', { class: 'stepper' }, [
          el('button', { class: 'secondary small', text: '\u2212', onclick: () => set({ dice: Math.max(3, ld.dice - 1) }) }),
          el('span', { class: 'val', text: ld.dice }),
          el('button', { class: 'secondary small', text: '+', onclick: () => set({ dice: Math.min(6, ld.dice + 1) }) })
        ])
      ]));
      const sw = el('label', { class: 'switch' }); const cb = el('input', { type: 'checkbox' }); cb.checked = ld.wild;
      cb.addEventListener('change', () => set({ wild: cb.checked })); sw.appendChild(cb); sw.appendChild(el('span', { class: 'track' }));
      children.push(el('div', { class: 'settings-row' }, [el('div', {}, [el('div', { class: 'label', text: '1s are wild' }), el('div', { class: 'sub', text: '1s count as any face' })]), sw]));
      children.push(el('div', { style: 'height:12px' }));
      children.push(startBtn('Start Liar\'s Dice'));
    } else if (isHost && game === 'werewolf') {
      const ws = room.settings.werewolf || { wolves: 0, seer: true, doctor: true, hunt: 45, priest: false, alpha: false };
      const set = (patch) => updateSettings({ werewolf: { ...ws, ...patch } });
      children.push(el('div', { class: 'settings-row' }, [el('div', {}, [el('div', { class: 'label', text: 'Werewolves' }), el('div', { class: 'sub', text: 'Auto = 1 for 5\u20136 players, 2 for 7\u20139, 3 for 10+' })])]));
      const wt = el('div', { class: 'diff-tabs' });
      [[0, 'Auto'], [1, '1'], [2, '2'], [3, '3']].forEach(([v, t]) => wt.appendChild(el('button', { class: ws.wolves === v ? 'active' : '', text: t, onclick: () => set({ wolves: v }) })));
      children.push(wt);
      const toggle = (label, sub, key) => {
        const sw = el('label', { class: 'switch' });
        const cb = el('input', { type: 'checkbox' }); cb.checked = ws[key];
        cb.addEventListener('change', () => set({ [key]: cb.checked }));
        sw.appendChild(cb); sw.appendChild(el('span', { class: 'track' }));
        return el('div', { class: 'settings-row' }, [el('div', {}, [el('div', { class: 'label', text: label }), el('div', { class: 'sub', text: sub })]), sw]);
      };
      children.push(el('div', { style: 'height:10px' }));
      children.push(toggle('Seer', 'Checks one player each night', 'seer'));
      children.push(toggle('Doctor', 'Protects one player each night', 'doctor'));
      children.push(toggle('\ud83d\udc3a\ud83d\udc51 Alpha Wolf', room.players.length < 7 ? 'Needs 7+ players (off until then).' : 'Once per game (night 2+), one wolf can turn the victim into a wolf instead. Then the Alpha\u2019s vote secretly doesn\u2019t count the next day.', 'alpha'));
      children.push(toggle('\u271d\ufe0f Priest', 'If the wolves kill the Priest on night 1, the Priest turns wolf and one wolf turns villager', 'priest'));
      children.push(el('div', { class: 'settings-row' }, [el('div', {}, [el('div', { class: 'label', text: 'Hunt timer' }), el('div', { class: 'sub', text: 'Night ends when time runs out. Wolves still split = the hunt fails.' })])]));
      const ht = el('div', { class: 'diff-tabs' });
      [[0, 'Off'], [30, '30s'], [45, '45s'], [60, '60s']].forEach(([v, t]) => ht.appendChild(el('button', { class: (ws.hunt == null ? 45 : ws.hunt) === v ? 'active' : '', text: t, onclick: () => set({ hunt: v }) })));
      children.push(ht);
      children.push(el('div', { style: 'height:12px' }));
      children.push(startBtn('Start Werewolf'));
    } else if (isHost && game === 'calledshot') {
      const cs = room.settings.calledshot || { sport: 'bocce', turns: 3 };
      const set = (patch) => updateSettings({ calledshot: { ...cs, ...patch } });
      children.push(el('div', { class: 'settings-row' }, [el('div', {}, [el('div', { class: 'label', text: 'Which game?' }), el('div', { class: 'sub', text: 'Spots you can call come from this game' })])]));
      const sp = el('div', { class: 'diff-tabs tg-games' });
      [['bocce', 'Bocce'], ['bullseye', 'Bullseye'], ['shuffleboard', 'Shuffleboard'], ['shufflealley', 'ShuffleAlley']].forEach(([v, t]) => sp.appendChild(el('button', { class: cs.sport === v ? 'active' : '', text: t, onclick: () => set({ sport: v }) })));
      children.push(sp);
      children.push(el('div', { class: 'settings-row' }, [
        el('div', {}, [el('div', { class: 'label', text: 'Shots each' })]),
        el('div', { class: 'stepper' }, [
          el('button', { class: 'secondary small', text: '\u2212', onclick: () => set({ turns: Math.max(1, cs.turns - 1) }) }),
          el('span', { class: 'val', text: cs.turns }),
          el('button', { class: 'secondary small', text: '+', onclick: () => set({ turns: Math.min(10, cs.turns + 1) }) })
        ])
      ]));
      children.push(el('div', { style: 'height:12px' }));
      children.push(startBtn('Start Called Shot'));
    } else if (isHost && game === 'target') {
      const tg = room.settings.target || { sport: 'bocce', imposters: 1 };
      const set = (patch) => updateSettings({ target: { ...tg, ...patch } });
      const GAMES = {
        bocce: ['Bocce', '0, 10, 20, 30, 40, 50'],
        bullseye: ['Bullseye', '0, Front/Back 1\u20133, 10, 20, 25, Bullseye, Double'],
        shuffleboard: ['Shuffleboard', '0, 10, 8 Left/Right, 7 Left/Right, \u221210'],
        shufflealley: ['ShuffleAlley', '0, 1, 2, 3']
      };
      children.push(el('div', { class: 'settings-row' }, [el('div', {}, [el('div', { class: 'label', text: 'Which game?' }), el('div', { class: 'sub', text: 'Targets: ' + (GAMES[tg.sport] || GAMES.bocce)[1] })])]));
      const sp = el('div', { class: 'diff-tabs tg-games' });
      Object.entries(GAMES).forEach(([v, [t]]) => sp.appendChild(el('button', { class: tg.sport === v ? 'active' : '', text: t, onclick: () => set({ sport: v }) })));
      children.push(sp);
      children.push(el('div', { class: 'settings-row' }, [el('div', {}, [el('div', { class: 'label', text: 'Imposters' })])]));
      const im = el('div', { class: 'diff-tabs' });
      [[1, '1'], [2, '2 (6+ players)']].forEach(([v, t]) => im.appendChild(el('button', { class: tg.imposters === v ? 'active' : '', text: t, onclick: () => set({ imposters: v }) })));
      children.push(im);
      children.push(el('div', { style: 'height:16px' }));
      children.push(startBtn('Start Hit the Number'));
    } else if (isHost && game === 'clue') {
      children.push(el('p', { class: 'center-note', text: '3\u20136 players. Turn order follows the player list above.' }));
      if (room.players.length > 6) children.push(el('p', { class: 'error-text', text: 'Clue supports up to 6 players.' }));
      children.push(startBtn('Start Clue'));
    } else if (isHost && game === 'offmap') {
      const om = room.settings.offmap || { chaos: false, chaosDelay: 10, chaosWait: true, decoy: false, mole: false, moles: 1, agent: false };
      // Mole mode (reverse): a few hidden moles know the location; replaces the single Weasel
      const swM = el('label', { class: 'switch' });
      const cbM = el('input', { type: 'checkbox' }); cbM.checked = !!om.mole;
      cbM.addEventListener('change', () => updateSettings({ offmap: { ...om, mole: cbM.checked } }));
      swM.appendChild(cbM); swM.appendChild(el('span', { class: 'track' }));
      children.push(el('div', { class: 'settings-row' }, [
        el('div', {}, [el('div', { class: 'label', text: '\ud83d\udc3e Weasel Pack' }), el('div', { class: 'sub', text: '1\u20133 Weasels at a similar but different location. Catch them all.' })]), swM
      ]));
      if (om.mole) {
        const packToggle = (key, label, sub) => {
          const sw = el('label', { class: 'switch' });
          const cb = el('input', { type: 'checkbox' }); cb.checked = !!om[key];
          cb.addEventListener('change', () => updateSettings({ offmap: { ...om, [key]: cb.checked } }));
          sw.appendChild(cb); sw.appendChild(el('span', { class: 'track' }));
          return el('div', { class: 'settings-row' }, [el('div', {}, [el('div', { class: 'label', text: label }), el('div', { class: 'sub', text: sub })]), sw]);
        };
        children.push(packToggle('comeback', '\u23ea Comeback', 'Voted out? 10 seconds to guess the other side\u2019s location. Right = back in, and the whole table is reshuffled.'));
        children.push(packToggle('hidden', '\u2753 Hidden count', 'The game secretly picks how many Weasels. After each elimination, everyone votes to keep going or end.'));
      }
      if (om.mole && !om.hidden) {
        const maxM = Math.max(1, Math.min(3, Math.floor((room.players.length - 1) / 2)));
        const mc = Math.min(om.moles || 1, maxM);
        const setM = (v) => updateSettings({ offmap: { ...om, moles: Math.min(maxM, Math.max(1, v)) } });
        children.push(el('div', { class: 'settings-row' }, [
          el('div', {}, [el('div', { class: 'label', text: 'Number of Weasels' }), el('div', { class: 'sub', text: `Up to ${maxM} with ${room.players.length} players` })]),
          el('div', { class: 'stepper' }, [
            el('button', { class: 'secondary small', text: '\u2212', onclick: () => setM(mc - 1) }),
            el('span', { class: 'val', text: mc }),
            el('button', { class: 'secondary small', text: '+', onclick: () => setM(mc + 1) })
          ])
        ]));
      }
      if (!om.mole) {
      const swA = el('label', { class: 'switch' });
      const cbA = el('input', { type: 'checkbox' }); cbA.checked = !!om.agent;
      cbA.addEventListener('change', () => updateSettings({ offmap: { ...om, agent: cbA.checked } }));
      swA.appendChild(cbA); swA.appendChild(el('span', { class: 'track' }));
      children.push(el('div', { class: 'settings-row' }, [
        el('div', {}, [el('div', { class: 'label', text: '\ud83d\udd75\ufe0f Double Agent' }), el('div', { class: 'sub', text: room.players.length < 5 ? 'Needs 5+ players (off until then).' : 'One crew member secretly knows the Weasel and wins with them.' })]), swA
      ]));
      const swD = el('label', { class: 'switch' });
      const cbD = el('input', { type: 'checkbox' }); cbD.checked = !!om.decoy;
      cbD.addEventListener('change', () => updateSettings({ offmap: { ...om, decoy: cbD.checked, chaos: cbD.checked ? false : om.chaos } }));
      swD.appendChild(cbD); swD.appendChild(el('span', { class: 'track' }));
      children.push(el('div', { class: 'settings-row' }, [
        el('div', {}, [el('div', { class: 'label', text: '\ud83c\udfad Decoy mode' }), el('div', { class: 'sub', text: 'The Weasel doesn\u2019t know. They get a similar wrong location.' })]), swD
      ]));
      if (!om.decoy) {
      const sw = el('label', { class: 'switch' });
      const cb = el('input', { type: 'checkbox' }); cb.checked = !!om.chaos;
      cb.addEventListener('change', () => updateSettings({ offmap: { ...om, chaos: cb.checked } }));
      sw.appendChild(cb); sw.appendChild(el('span', { class: 'track' }));
      children.push(el('div', { class: 'settings-row' }, [
        el('div', {}, [el('div', { class: 'label', text: '\ud83c\udf00 Chaos mode' }), el('div', { class: 'sub', text: 'Weasel can re-deal the round once' })]), sw
      ]));
      if (om.chaos) {
        const random = om.chaosDelay === 0;
        const d = random ? 10 : (om.chaosDelay || 10);
        const setD = (v) => updateSettings({ offmap: { ...om, chaosDelay: v === 0 ? 0 : Math.min(20, Math.max(3, v)) } });
        children.push(el('div', { class: 'settings-row' }, [
          el('div', {}, [el('div', { class: 'label', text: 'Chaos delay' }), el('div', { class: 'sub', text: random ? 'Random 3\u201320s, nobody knows' : 'Time to catch them with a vote' })]),
          random ? el('span', { class: 'val', text: '\ud83c\udfb2' }) : el('div', { class: 'stepper' }, [
            el('button', { class: 'secondary small', text: '\u2212', onclick: () => setD(d - 1) }),
            el('span', { class: 'val', text: d + 's' }),
            el('button', { class: 'secondary small', text: '+', onclick: () => setD(d + 1) })
          ])
        ]));
        const sw2 = el('label', { class: 'switch' });
        const cb2 = el('input', { type: 'checkbox' }); cb2.checked = om.chaosWait !== false;
        cb2.addEventListener('change', () => updateSettings({ offmap: { ...om, chaosWait: cb2.checked } }));
        sw2.appendChild(cb2); sw2.appendChild(el('span', { class: 'track' }));
        const mt = el('div', { class: 'diff-tabs' });
        [['set', 'Set time'], ['random', '\ud83c\udfb2 Random']].forEach(([k, label]) => mt.appendChild(el('button', {
          class: (k === 'random') === random ? 'active' : '', text: label,
          onclick: () => setD(k === 'random' ? 0 : 10)
        })));
        children.push(mt);
        children.push(el('div', { class: 'settings-row' }, [
          el('div', {}, [el('div', { class: 'label', text: '2-minute lock' }), el('div', { class: 'sub', text: 'Chaos can\u2019t be used in the first 2 minutes' })]), sw2
        ]));
      }
      } else children.push(el('p', { class: 'sub', text: 'Chaos mode is off while Decoy mode is on (the Weasel doesn\u2019t know they\u2019re the Weasel).' }));
      }
      children.push(el('div', { style: 'height:18px' }));
      children.push(startBtn('Start The Weasel'));
    } else if (isHost) {
      const s = room.settings;
      const settingsBox = el('div', {});
      const impRow = el('div', { class: 'settings-row' }, [
        el('div', {}, [el('div', { class: 'label', text: 'Imposters' }), el('div', { class: 'sub', text: 'How many players get the different word' })]),
        el('div', { class: 'stepper' }, [
          el('button', { class: 'secondary small', text: '\u2212', onclick: () => updateSettings({ imposterCount: Math.max(1, s.imposterCount - 1) }) }),
          el('span', { class: 'val', text: s.imposterCount }),
          el('button', { class: 'secondary small', text: '+', onclick: () => updateSettings({ imposterCount: Math.min(maxImposters, s.imposterCount + 1) }) })
        ])
      ]);
      const mrwRow = el('div', { class: 'settings-row' }, [
        el('div', {}, [el('div', { class: 'label', text: 'Mr. White' }), el('div', { class: 'sub', text: 'One player gets no word at all' })]),
        (() => {
          const sw = el('label', { class: 'switch' });
          const cb = el('input', { type: 'checkbox' });
          cb.checked = s.mrWhite;
          cb.addEventListener('change', () => updateSettings({ mrWhite: cb.checked }));
          sw.appendChild(cb);
          sw.appendChild(el('span', { class: 'track' }));
          return sw;
        })()
      ]);
      const diffRow = el('div', { class: 'settings-row' }, [
        el('div', {}, [el('div', { class: 'label', text: 'Word difficulty' })]),
      ]);
      const diffTabs = el('div', { class: 'diff-tabs' });
      [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard'], ['all', 'All']].forEach(([d, label]) => {
        diffTabs.appendChild(el('button', {
          class: d === s.difficulty ? 'active' : '', text: label,
          onclick: () => updateSettings({ difficulty: d })
        }));
      });
      settingsBox.appendChild(impRow);
      settingsBox.appendChild(mrwRow);
      settingsBox.appendChild(diffRow);
      settingsBox.appendChild(diffTabs);
      children.push(settingsBox);

      const canStart = room.players.length >= 3;
      children.push(el('div', { class: 'stack top' }, [
        !canStart ? el('p', { text: 'Need at least 3 players to start.' }) : null,
        el('button', {
          class: 'primary', id: 'start-btn', text: 'Start Game', disabled: !canStart ? 'true' : null,
          onclick: () => {
            socket.emit('start_game', { code: state.code, playerId: state.playerId }, (res) => {
              if (res && !res.ok) { state.error = res.error; render(); }
            });
          }
        })
      ]));
      if (!canStart) settingsBox.querySelector('button.primary') && null;
    } else {
      children.push(el('div', { class: 'spacer' }));
      children.push(el('p', { class: 'center-note', text: 'Sit tight \u2014 the host will start the round.' }));
    }

    screen(children);
    if (isHost) {
      const startBtn = root.querySelector('#start-btn') || root.querySelector('button.primary');
      if (startBtn && room.players.length < minPlayers) startBtn.disabled = true;
    }
  };

  function updateSettings(patch) {
    const s = { ...state.room.settings, ...patch };
    socket.emit('update_settings', { code: state.code, playerId: state.playerId, settings: s });
  }

  VIEWS.reveal = function () {
    const role = state.myRole;
    const room = state.room;
    const isHost = room && room.hostId === state.playerId;
    if (!role) { screen([brand(), el('p', { text: 'Dealing words\u2026' })]); return; }

    const card = buildPeekCard();

    screen([
      brand(),
      el('div', { class: 'card-reveal' }, [
        card,
        el('p', { text: 'Memorize it. Do not show anyone else\u2019s screen. You can check it again anytime this round.' }),
        isHost
          ? el('button', { class: 'primary', text: 'Continue to Speaking Order', onclick: () => socket.emit('advance_phase', { code: state.code, playerId: state.playerId, to: 'order' }) })
          : el('p', { class: 'center-note', text: 'Waiting for the host to continue.' })
      ])
    ]);
  };

  VIEWS.order = function () {
    const room = state.room;
    const isHost = room.hostId === state.playerId;
    const list = el('div', { class: 'order-list' });
    room.round.order.forEach((name, i) => {
      list.appendChild(el('div', { class: 'order-item' }, [
        el('span', { class: 'num', text: i + 1 }),
        el('span', { text: name })
      ]));
    });
    const container = el('div', { class: 'screen' }, [
      brand(),
      el('h2', { text: 'Speaking order' }),
      el('p', { text: 'Going in this order, each player says one short clue about their word out loud.' }),
      list,
      el('div', { class: 'spacer' }),
      isHost
        ? el('button', { class: 'primary', text: 'Start Discussion', onclick: () => socket.emit('advance_phase', { code: state.code, playerId: state.playerId, to: 'discuss' }) })
        : el('p', { class: 'center-note', text: 'Waiting for the host to start discussion.' })
    ]);
    root.appendChild(container);
    appendPeekFab(container);
  };

  VIEWS.discuss = function () {
    const room = state.room;
    const isHost = room.hostId === state.playerId;
    const container = el('div', { class: 'screen' }, [
      brand(),
      el('h2', { text: 'Open discussion' }),
      el('p', { text: 'Talk it out. Who sounded unsure? Who gave a vague clue? Move on whenever you\u2019re ready.' }),
      el('div', { class: 'spacer' }),
      isHost
        ? el('button', { class: 'primary', text: 'Start Voting', onclick: () => socket.emit('advance_phase', { code: state.code, playerId: state.playerId, to: 'vote' }) })
        : el('p', { class: 'center-note', text: 'Waiting for the host to open voting.' })
    ]);
    root.appendChild(container);
    appendPeekFab(container);
  };

  VIEWS.vote = function () {
    const room = state.room;
    const isHost = room.hostId === state.playerId;
    const grid = el('div', { class: 'vote-grid' });
    room.players.forEach(p => {
      const selected = state.voteTarget === p.id;
      grid.appendChild(el('div', {
        class: 'vote-option' + (selected ? ' selected' : ''),
        onclick: () => {
          state.voteTarget = p.id;
          socket.emit('cast_vote', { code: state.code, playerId: state.playerId, targetId: p.id });
          render();
        }
      }, [el('span', { text: p.name + (p.id === state.playerId ? ' (you)' : '') }), selected ? el('span', { class: 'count', text: 'Selected' }) : null]));
    });
    const container = el('div', { class: 'screen' }, [
      brand(),
      el('h2', { text: 'Who is the imposter?' }),
      el('p', { text: 'Tap a player to cast your vote.' }),
      grid,
      el('div', { class: 'progress-pill', text: `${room.round.votesCount}/${room.round.totalCount} voted` }),
      el('div', { class: 'spacer' }),
      isHost ? el('button', { class: 'secondary', text: 'Host Override: Tally Now', onclick: () => socket.emit('force_tally', { code: state.code, playerId: state.playerId }) }) : null
    ]);
    root.appendChild(container);
    appendPeekFab(container);
  };

  VIEWS.results = function () {
    const room = state.room;
    const r = room.round;
    const isHost = room.hostId === state.playerId;

    if (r.awaitingMrWhiteGuess) {
      const isMrWhite = state.myRole && state.myRole.role === 'mrwhite';
      if (isMrWhite) {
        const guessInput = el('input', { type: 'text', placeholder: 'Guess the civilian word' });
        screen([
          brand(),
          el('h2', { text: 'You were caught!' }),
          el('p', { text: 'Last chance: guess the civilians\u2019 secret word exactly to steal the win.' }),
          guessInput,
          el('button', {
            class: 'primary', text: 'Submit Guess', onclick: () => {
              socket.emit('mrwhite_guess', { code: state.code, playerId: state.playerId, guess: guessInput.value });
            }
          })
        ]);
      } else {
        screen([brand(), el('h2', { text: 'Mr. White was caught\u2026' }), el('p', { text: 'They are guessing the secret word. Hang tight.' })]);
      }
      return;
    }

    const eliminated = room.players.find(p => p.id === r.eliminatedId);
    let bannerClass = 'civ', headline = 'Civilians win';
    if (r.winner === 'imposters') { bannerClass = 'imp'; headline = 'Imposters win'; }
    if (r.winner === 'mrwhite') { bannerClass = 'mrw'; headline = 'Mr. White wins'; }
    if (r.winner === 'undecided') { headline = 'Round over'; }

    const banner = el('div', { class: 'result-banner ' + bannerClass }, [
      el('h2', { text: headline }),
      el('p', { text: eliminated ? `${eliminated.name} was voted out.` : 'No one was voted out (tie).' , style: 'margin-bottom:0' })
    ]);

    const list = el('div', { class: 'role-reveal-list' });
    (r.revealedRoles || []).forEach(pr => {
      const isElim = pr.id === r.eliminatedId;
      list.appendChild(el('div', { class: 'role-reveal-row' + (isElim ? ' eliminated' : '') }, [
        el('span', { text: pr.name }),
        el('span', { class: 'tag ' + pr.role, text: pr.role === 'mrwhite' ? 'MR. WHITE' : pr.role.toUpperCase() + (pr.word ? ': ' + pr.word : '') })
      ]));
    });

    screen([
      brand(),
      banner,
      list,
      el('div', { class: 'spacer' }),
      isHost
        ? el('button', { class: 'primary', text: 'Play Again', onclick: () => socket.emit('play_again', { code: state.code, playerId: state.playerId }) })
        : el('p', { class: 'center-note', text: 'Waiting for the host to start a new round.' })
    ]);
  };

  // ---------------- SOCKET EVENTS ----------------

  socket.on('connect', () => {
    if (document.readyState === 'loading') {
      // Wait for all game scripts before rejoining, or the game screen may not exist yet.
      document.addEventListener('DOMContentLoaded', rejoinSaved, { once: true });
    } else rejoinSaved();
  });
  function rejoinSaved() {
    const saved = localStorage.getItem('undercover_session');
    if (saved) {
      const { code, playerId } = JSON.parse(saved);
      socket.emit('rejoin_room', { code, playerId }, (res) => {
        if (res.ok) {
          state.code = code; state.playerId = playerId; state.room = res.room;
          state.isHost = res.room.hostId === playerId;
          state.view = phaseToView(res.room);
          render();
        } else {
          clearSession();
        }
      });
    }
  }

  socket.on('room_update', (room) => {
    state.room = room;
    if (state.code) {
      const nextView = phaseToView(room);
      if (nextView !== state.view) {
        if (nextView === 'reveal') { state.peeking = false; state.peekModalOpen = false; }
        if (nextView === 'vote') { state.voteTarget = null; }
        if (nextView === 'lobby') { state.myRole = null; state.peekModalOpen = false; state.error = ''; }
        state.view = nextView;
      }
      render();
    }
  });

  socket.on('your_role', (role) => {
    state.myRole = role;
    render();
  });

  socket.on('room_ended', () => {
    goHome();
  });

  function phaseToView(room) {
    if (!room.round) return 'lobby';
    if (room.round.game === 'offmap') return 'offmap';
    if (room.round.game === 'clue') return 'clue';
    if (room.round.game === 'target') return 'target';
    if (room.round.game === 'werewolf') return 'werewolf';
    if (room.round.game === 'calledshot') return 'calledshot';
    if (room.round.game === 'codenames') return 'codenames';
    if (room.round.game === 'coup') return 'coup';
    if (room.round.game === 'liarsdice') return 'liarsdice';
    if (room.round.game === 'scatter') return 'scatter';
    if (room.round.game === 'lying') return 'lying';
    if (room.round.game === 'sketchy') return 'sketchy';
    return room.round.phase || 'reveal';
  }

  window.addEventListener('beforeunload', () => { /* keep session for reconnect */ });

  // Shared toolkit for game modules (public/*.js)
  window.App = { socket, state, root, el, render, brand, buildPeekCard, appendPeekFab, VIEWS, GAME_NAMES };

  render();
  loadMe();

  // Register service worker for installability
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }
})();
