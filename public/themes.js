// Background themes. Shared by the browser (window.ThemeKit) and the server (require) so ids stay in sync.
// Team themes use team colours + a sport pattern only (no logos).
(function (root) {
  const FB = ['🏈', '🏈', '⭐', '🏈'];
  const HK = ['🏒', '🏒', '🥅', '🏒'];
  // [id, label, c1, c2, c3?]
  const NFL = [
    ['ari', 'Arizona', '#97233F', '#000000', '#FFFFFF'], ['atl', 'Atlanta', '#A71930', '#000000', '#A5ACAF'],
    ['bal', 'Baltimore', '#241773', '#000000', '#9E7C0C'], ['buf', 'Buffalo', '#00338D', '#C60C30'],
    ['car', 'Carolina', '#0085CA', '#101820', '#BFC0BF'], ['chi', 'Chicago', '#0B162A', '#C83803'],
    ['cin', 'Cincinnati', '#FB4F14', '#000000'], ['cle', 'Cleveland', '#311D00', '#FF3C00'],
    ['dal', 'Dallas', '#041E42', '#869397', '#003594'], ['den', 'Denver', '#FB4F14', '#002244'],
    ['det', 'Detroit', '#0076B6', '#B0B7BC'], ['gb', 'Green Bay', '#203731', '#FFB612'],
    ['hou', 'Houston', '#03202F', '#A71930'], ['ind', 'Indianapolis', '#002C5F', '#FFFFFF'],
    ['jax', 'Jacksonville', '#006778', '#D7A22A', '#101820'], ['kc', 'Kansas City', '#E31837', '#FFB81C'],
    ['lv', 'Las Vegas', '#000000', '#A5ACAF'], ['lac', 'LA (powder blue & gold)', '#0080C6', '#FFC20E'],
    ['lar', 'LA (royal blue & gold)', '#003594', '#FFA300'], ['mia', 'Miami', '#008E97', '#FC4C02'],
    ['min', 'Minnesota', '#4F2683', '#FFC62F'], ['ne', 'New England', '#002244', '#C60C30', '#B0B7BC'],
    ['no', 'New Orleans', '#101820', '#D3BC8D'], ['nyg', 'New York (blue & red)', '#0B2265', '#A71930', '#FFFFFF'],
    ['nyj', 'New York (green & white)', '#125740', '#FFFFFF'], ['phi', 'Philadelphia', '#004C54', '#A5ACAF'],
    ['pit', 'Pittsburgh', '#101820', '#FFB612'], ['sf', 'San Francisco', '#AA0000', '#B3995D'],
    ['sea', 'Seattle', '#002244', '#69BE28'], ['tb', 'Tampa Bay', '#D50A0A', '#34302B', '#FF7900'],
    ['ten', 'Tennessee', '#0C2340', '#4B92DB', '#C8102E'], ['was', 'Washington', '#5A1414', '#FFB612']
  ];
  const NHL = [
    ['ana', 'Anaheim', '#F47A38', '#000000', '#B9975B'], ['bos', 'Boston', '#000000', '#FFB81C'],
    ['buf', 'Buffalo', '#003087', '#FFB81C'], ['cgy', 'Calgary', '#C8102E', '#F1BE48'],
    ['car', 'Carolina', '#CE1126', '#000000'], ['chi', 'Chicago', '#CF0A2C', '#000000'],
    ['col', 'Colorado', '#6F263D', '#236192'], ['cbj', 'Columbus', '#002654', '#CE1126'],
    ['dal', 'Dallas', '#006847', '#8F8F8C'], ['det', 'Detroit', '#CE1126', '#FFFFFF'],
    ['edm', 'Edmonton', '#041E42', '#FF4C00'], ['fla', 'Florida', '#C8102E', '#041E42', '#B9975B'],
    ['lak', 'Los Angeles', '#111111', '#A2AAAD'], ['min', 'Minnesota', '#154734', '#A6192E'],
    ['mtl', 'Montreal', '#AF1E2D', '#192168'], ['nsh', 'Nashville', '#041E42', '#FFB81C'],
    ['njd', 'New Jersey', '#CE1126', '#000000'], ['nyi', 'New York (blue & orange)', '#00539B', '#F47D30'],
    ['nyr', 'New York (blue & red)', '#0038A8', '#CE1126'], ['ott', 'Ottawa', '#000000', '#C52032', '#C2912C'],
    ['phi', 'Philadelphia', '#F74902', '#000000'], ['pit', 'Pittsburgh', '#000000', '#FCB514'],
    ['sjs', 'San Jose', '#006D75', '#000000', '#EA7200'], ['sea', 'Seattle', '#001628', '#99D9D9'],
    ['stl', 'St. Louis', '#002F87', '#FCB514'], ['tbl', 'Tampa Bay', '#002868', '#FFFFFF'],
    ['tor', 'Toronto', '#00205B', '#FFFFFF'], ['uta', 'Utah', '#090909', '#71AFE5'],
    ['van', 'Vancouver', '#00205B', '#00843D'], ['vgk', 'Vegas', '#333F42', '#B4975A', '#C8102E'],
    ['wsh', 'Washington', '#041E42', '#C8102E'], ['wpg', 'Winnipeg', '#041E42', '#004C97', '#AC162C']
  ];
  // [id, label, emojis, gradient]
  const FUN = [
    ['treats', 'Cookies, donuts & 💩', ['🍩', '🍪', '💩', '🍪'], 'linear-gradient(160deg, #ffd1e8, #ffe7c2, #d9b38c, #ffd1e8)'],
    ['unicorn', 'Unicorns & rainbows', ['🦄', '🌈', '✨', '💖'], 'linear-gradient(160deg, #ff7eb9, #ffb86b, #fff27a, #7affb2, #7ad7ff, #b48bff)'],
    ['arcade', 'Retro arcade', ['👾', '🕹️', '⭐', '👾'], 'linear-gradient(160deg, #1a0033, #3d0066, #00111f)'],
    ['space', 'Outer space', ['🚀', '🪐', '⭐', '🌙'], 'linear-gradient(160deg, #020024, #0b1a4a, #2b0b3f)'],
    ['dinos', 'Dinosaurs', ['🦖', '🦕', '🌋', '🌴'], 'linear-gradient(160deg, #1f4d2b, #4f7a28, #8a6d3b)'],
    ['pizza', 'Pizza party', ['🍕', '🍕', '🧀', '🍅'], 'linear-gradient(160deg, #c0392b, #f39c12, #f7dc6f)'],
    ['tacos', 'Taco Tuesday', ['🌮', '🌯', '🌶️', '🥑'], 'linear-gradient(160deg, #e67e22, #f1c40f, #27ae60)'],
    ['disco', 'Disco night', ['🪩', '💃', '🕺', '✨'], 'linear-gradient(160deg, #4a0072, #c2185b, #ff9800)'],
    ['beach', 'Beach day', ['🏖️', '🌴', '🌊', '☀️'], 'linear-gradient(180deg, #4fc3f7, #81d4fa 45%, #ffe0a3 46%, #f5c77e)'],
    ['haunted', 'Haunted house', ['👻', '🎃', '🦇', '🕸️'], 'linear-gradient(160deg, #1b0b2e, #3a1450, #ff6f00)'],
    ['nineties', "'90s neon", ['📼', '💾', '🛹', '📟'], 'linear-gradient(160deg, #00c9a7, #845ec2, #ff6f91)'],
    ['cats', 'Cats', ['🐱', '😺', '🐾', '🧶'], 'linear-gradient(160deg, #fbc2eb, #a6c1ee)'],
    ['dogs', 'Dogs', ['🐶', '🦴', '🐾', '🎾'], 'linear-gradient(160deg, #f6d365, #fda085)'],
    ['ducks', 'Rubber ducks', ['🦆', '🛁', '🫧', '🦆'], 'linear-gradient(160deg, #4facfe, #00f2fe)'],
    ['money', 'Make it rain', ['💸', '💰', '🤑', '💵'], 'linear-gradient(160deg, #0b3d0b, #1e7b34, #8bc34a)'],
    ['coffee', 'Coffee break', ['☕', '🥐', '📎', '☕'], 'linear-gradient(160deg, #3e2723, #6d4c41, #bcaaa4)'],
    ['sportsbar', 'Sports bar', ['🍺', '🍔', '🏆', '🍟'], 'linear-gradient(160deg, #1a1a1a, #5d4037, #ffb300)'],
    ['holiday', 'Holiday', ['🎄', '🎅', '❄️', '🎁'], 'linear-gradient(160deg, #0b5d1e, #b71c1c, #0b5d1e)']
  ];
  // [id, label, background]
  const COLOURS = [
    ['midnight', 'Midnight', 'linear-gradient(160deg, #0f2027, #203a43, #2c5364)'],
    ['ocean', 'Ocean', 'linear-gradient(160deg, #1e3c72, #2a5298, #36d1dc)'],
    ['forest', 'Forest', 'linear-gradient(160deg, #134e5e, #71b280)'],
    ['sunset', 'Sunset', 'linear-gradient(160deg, #ff512f, #f09819, #dd2476)'],
    ['lavender', 'Lavender', 'linear-gradient(160deg, #a18cd1, #fbc2eb)'],
    ['blush', 'Blush', 'linear-gradient(160deg, #ffdde1, #ee9ca7)'],
    ['slate', 'Slate', 'linear-gradient(160deg, #434343, #6b7a8f)'],
    ['ember', 'Ember', 'linear-gradient(160deg, #3a0000, #b31217, #e52d27)'],
    ['mint', 'Mint', 'linear-gradient(160deg, #a8e6cf, #56ab91)'],
    ['gold', 'Gold', 'linear-gradient(160deg, #b8860b, #ffd700, #b8860b)'],
    ['royal', 'Royal', 'linear-gradient(160deg, #141e30, #243b55, #6a3093)'],
    ['rainbow', 'Rainbow', 'linear-gradient(90deg, #ff595e, #ffca3a, #8ac926, #1982c4, #6a4c93)']
  ];

  function stripes(c) {
    const [a, b, d] = c;
    return d
      ? `repeating-linear-gradient(135deg, ${a} 0 40px, ${b} 40px 52px, ${d} 52px 58px, ${a} 58px 98px)`
      : `repeating-linear-gradient(135deg, ${a} 0 40px, ${b} 40px 52px, ${a} 52px 92px)`;
  }

  const THEMES = [];
  NFL.forEach(([id, label, ...c]) => THEMES.push({ id: 'nfl-' + id, group: 'NFL', label, emojis: FB, faint: true, bg: stripes(c), colors: c }));
  NHL.forEach(([id, label, ...c]) => THEMES.push({ id: 'nhl-' + id, group: 'NHL', label, emojis: HK, faint: true, bg: stripes(c), colors: c }));
  FUN.forEach(([id, label, emojis, bg]) => THEMES.push({ id: 'fun-' + id, group: 'Fun', label, emojis, bg }));
  COLOURS.forEach(([id, label, bg]) => THEMES.push({ id: 'col-' + id, group: 'Colours', label, bg }));

  const GROUPS = ['NFL', 'NHL', 'Fun', 'Colours'];
  const byId = Object.fromEntries(THEMES.map(t => [t.id, t]));

  // Old ids from the first version of personal themes
  const LEGACY = { steve: 'nfl-pit', wes: 'nhl-phi', neil: 'nfl-nyg', kyle: 'nhl-ott', mo: 'fun-treats' };

  function tile(emojis, faint, size) {
    const pos = [[10, 45, 34], [68, 105, 30], [76, 40, 20], [16, 102, 18]];
    const op = faint ? " opacity='0.55'" : '';
    const t = pos.map(([x, y, s], i) => `<text x='${x}' y='${y}' font-size='${s}'${op}>${emojis[i] || ''}</text>`).join('');
    return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'>${t}</svg>`)}")`;
  }

  // CSS background for a theme. tileSize lets previews use a smaller pattern.
  function css(id, tileSize) {
    const t = byId[id];
    if (!t) return null;
    const s = (tileSize || 120) + 'px';
    if (!t.emojis) return { backgroundImage: t.bg, backgroundSize: '100% 100%' };
    return { backgroundImage: tile(t.emojis, t.faint) + ', ' + t.bg, backgroundSize: `${s} ${s}, 100% 100%` };
  }

  const kit = { THEMES, GROUPS, byId, LEGACY, css, isValid: (id) => !!byId[id] };
  if (typeof module !== 'undefined' && module.exports) module.exports = kit;
  else root.ThemeKit = kit;
})(typeof window !== 'undefined' ? window : this);
