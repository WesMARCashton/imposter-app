// How-to-play instructions for every game. Opens as an overlay on top of the app.
(function () {
  const A = window.App;
  const { el } = A;

  const HELP = {
    undercover: {
      name: 'Undercover',
      players: '3+ players',
      goal: 'Find the imposter(s) hiding among you.',
      sections: [
        ['Setup', [
          'Most players are Civilians and get the same secret word.',
          'Imposters get a different but related word (e.g. Coffee vs. Tea). They don’t know they’re the imposter.',
          'Optional Mr. White gets no word at all and has to bluff.'
        ]],
        ['How to play', [
          'Press and hold your card to see your word. Don’t show anyone.',
          'Go around in the speaking order shown. Each player says ONE word or short clue about their word.',
          'Be vague enough that imposters can’t guess your word, but clear enough that civilians trust you.',
          'Discuss, then everyone votes on who they think is an imposter.'
        ]],
        ['Winning', [
          'Civilians win if the vote eliminates the imposter.',
          'Imposters win if the vote misses or ties.',
          'If Mr. White is voted out, he gets one guess at the civilians’ word. Right guess = Mr. White wins.'
        ]],
        ['Tips', [
          'Tap "My Word" anytime to check your word again.',
          'If your word seems slightly off from everyone else’s clues, you might be the imposter.'
        ]]
      ]
    },
    offmap: {
      name: 'The Weasel',
      players: '3+ players',
      goal: 'Crew: find the Weasel. Weasel: figure out where everyone is.',
      sections: [
        ['Setup', [
          'Everyone gets the same secret location (e.g. Casino) and a job there (e.g. Dealer).',
          'One player is the Weasel. They don’t know the location.',
          'Press and hold your card to see your location and job.'
        ]],
        ['How to play', [
          'The app picks who asks first. Ask any player one question about the location.',
          'Whoever answers asks the next question. You can’t ask back the person who just asked you.',
          'Stuck? Use the question card on your screen. Skip deals a new one; Previous goes back.',
          'Everyone sees 20 possible locations (a random mix from 60, always including the real one). Tap to cross off ones you’ve ruled out.',
          'Answers that are too vague make you look like the Weasel. Answers that are too specific give the location away.'
        ]],
        ['Ending the round', [
          'The Weasel can tap "I know where we are" at any time and guess. Right = Weasel wins. Wrong = Crew wins. If the Weasel gets voted out, they get 15 seconds to name the location and steal the win.',
          'Anyone can quietly tap "Ask for a vote". When a majority of players ask, voting opens (nobody sees who asked).',
          'There\u2019s no timer, but nobody can call a vote in the first 1:30. After that the host calls the vote, or it opens when a majority quietly asks for one. Everyone votes on who the Weasel is. Host hit it by mistake? "Back to questions" resumes the round.',
          'If the Weasel gets the most votes, they get one last guess at the location to steal the win.',
          'Wrong person voted out, or a tie = Weasel wins.'
        ]],
        ['\ud83d\udc3e Weasel Pack (optional)', [
          'The host picks how many Weasels (1\u20133). The crew all share the real location. The Weasels know they\u2019re Weasels and all share a different, similar location (Pharmacy instead of Hospital), with jobs there.',
          'Everyone gets question cards. Ask as usual. No vote in the first 1:30 of each round.',
          'At each vote, everyone still in picks who they think is a Weasel AND what the Weasels\u2019 location is.',
          'The most-voted player is out, Weasel or not, with a big reveal. A tie means nobody goes. Keep going until every Weasel is caught (crew wins) or the Weasels make up half the players left (Weasels win, e.g. 1 Weasel vs 1 crew).',
          '\u23ea Comeback (optional): when you\u2019re voted out, your role stays secret and you get 10 seconds to guess. A Weasel guesses the crew\u2019s location; crew guess the Weasels\u2019 location. Right = you\u2019re back in (+2) and the whole table is reshuffled: new crew and Weasel locations, new jobs, and the Weasels are re-dealt (same number still in, but on random people, so anyone could switch sides). Points carry over. Wrong = you\u2019re out and your role is revealed.',
          '\u2753 Hidden count (optional): the game secretly picks 1\u20133 Weasels and nobody sees how many are left. After every elimination, everyone still in taps Keep going or End game. One Keep going and the hunt continues. If everyone ends it: crew wins if no Weasels are left, otherwise the surviving Weasels win.',
          'Scoring, everyone for themselves: +1 every time you vote for a real Weasel, +3 if your last guess at the Weasels\u2019 location is right. Weasels get +1 for every round they survive and +2 for the last one standing.'
        ]],
        ['\ud83d\udd75\ufe0f Double Agent (optional, 5+ players)', [
          'One crew member is secretly the Double Agent. Their card shows who the Weasel is, but not the location.',
          'They act like crew and steer the vote away from the Weasel. If the Weasel wins, the Double Agent wins too. The Weasel doesn\u2019t know who their Double Agent is.',
          'With Chaos, the Double Agent stays the same person (never the Weasel) and their phone buzzes with the new Weasel\u2019s name.',
          'Bonus round after the result: everyone votes on who the Double Agent was. Name them and you get +1. If they slip away (wrong pick or a tie), the Double Agent gets +2.'
        ]],
        ['\ud83c\udfad Decoy mode (optional)', [
          'The Weasel doesn\u2019t know they\u2019re the Weasel. They get a location and job like everyone else, but their location is a similar, wrong one (Pharmacy instead of Hospital).',
          'Everyone, the Weasel included, is hunting for the odd one out. Can\u2019t be combined with Chaos mode.',
          'If the Weasel is voted out, they find out and get 15 seconds to guess the real location.'
        ]],
        ['\ud83c\udf00 Chaos mode (optional)', [
          'Once per round, the Weasel can tap Cause Chaos.',
          'After a short delay (the host sets 3\u201320 seconds, or Random so nobody knows) every phone buzzes: new location, new board, new jobs, and the Weasel is re-picked.',
          'If a vote opens during the delay (majority asks or the host calls it), the chaos is cancelled. Catch them!',
          'The new Weasel is picked completely at random. Whoever caused it has the same odds as everyone else.',
          'Chaos can only happen once per round, even if the Weasel changes.',
          'With the 2-minute lock on (host setting), the button doesn\u2019t work until 2 minutes into the questions.',
          'Chaos #2: three minutes after the first chaos lands (or gets blocked), whoever is the Weasel can cause chaos again. A vote can\u2019t stop this one.',
          'Three in a row: if you\u2019re the Weasel for the original deal and both chaos re-deals, the backfire is lifted and you can guess again.',
          'Backfire: if the Weasel who caused chaos is picked as the Weasel again, they lose the early "I know where we are" guess for the round.'
        ]]
      ]
    },
    codenames: {
      name: 'Codenames',
      players: '4+ players \u00b7 two teams',
      goal: 'Be the first team to find all your secret agents on the 25-word board.',
      sections: [
        ['Setup', [
          'Split into Red and Blue teams (2+ each). Each team picks one Spymaster \ud83d\udd75\ufe0f.',
          'Only Spymasters see the secret key on their phone: which words belong to Red, Blue, innocent bystanders, and the one Assassin.',
          'The starting team has 9 words to find; the other team has 8.'
        ]],
        ['Your team\u2019s turn', [
          'Your Spymaster gives a clue: ONE word + a number, e.g. \u201cOCEAN 2\u201d = two words on the board relate to ocean.',
          'The clue can\u2019t be a word that\u2019s on the board. No hints, gestures or faces from the Spymaster!',
          'Teammates talk it over and tap words. You get the number + 1 guesses.',
          'Your team\u2019s word: keep going. Bystander or the other team\u2019s word: your turn ends. You can also end your turn early.'
        ]],
        ['Winning', [
          'First team to reveal all their words wins (even if the other team reveals them for you).',
          'Tap the Assassin \u2620 and your team loses instantly.'
        ]]
      ]
    },
    coup: {
      name: 'Coup',
      players: '2\u20136 players \u00b7 best with 4\u20135',
      goal: 'Be the last player with any cards (influence) left.',
      sections: [
        ['Setup', [
          'Everyone gets 2 secret character cards and 2 coins. Lose both cards and you\u2019re out.',
          'There are 3 of each character: \ud83d\udc51 Duke, \ud83d\udde1\ufe0f Assassin, \u2693 Captain, \ud83d\udcdc Ambassador, \ud83d\udc83 Contessa.'
        ]],
        ['On your turn, pick one action', [
          'Income: +1 coin. Can\u2019t be stopped.',
          'Foreign Aid: +2 coins. Anyone claiming Duke can block it.',
          'Coup: pay 7, a player of your choice loses a card. Can\u2019t be stopped. With 10+ coins you MUST Coup.',
          '\ud83d\udc51 Tax (claim Duke): +3 coins.',
          '\ud83d\udde1\ufe0f Assassinate (claim Assassin): pay 3, target loses a card. Target can block by claiming Contessa.',
          '\u2693 Steal (claim Captain): take 2 coins from someone. They can block by claiming Captain or Ambassador.',
          '\ud83d\udcdc Exchange (claim Ambassador): draw 2 cards, keep the ones you want, return the rest.'
        ]],
        ['Bluffing & challenges', [
          'You can claim ANY character, whether you have it or not.',
          'When someone claims a character (to act or to block), anyone can Challenge.',
          'Challenged and they DO have it: they show it (and get a fresh card), and the challenger loses a card.',
          'Challenged and they DON\u2019T: they lose a card and their action/block fails.',
          'When you lose a card you pick which one to give up. It\u2019s then shown to everyone.'
        ]]
      ]
    },
    liarsdice: {
      name: 'Liar\u2019s Dice',
      players: '2\u20136 players',
      goal: 'Be the last player with dice left.',
      sections: [
        ['Each round', [
          'Everyone rolls their dice in secret (5 each to start). Only you see yours.',
          'Take turns bidding on ALL the dice on the table, e.g. \u201cfour 3s\u201d = at least four dice showing 3 across everyone.',
          'Each bid must go higher: more dice, or the same number of a higher face.',
          'If 1s are wild (default), every 1 counts as whatever face is being bid, and you can\u2019t bid on 1s.'
        ]],
        ['Calling Liar', [
          'On your turn, instead of raising you can call \u201cLiar!\u201d on the last bid.',
          'Everyone\u2019s dice are revealed and counted.',
          'If there are at least as many as bid, the caller loses a die. If not, the bidder loses a die.',
          'The loser starts the next round. Lose all your dice and you\u2019re out.'
        ]],
        ['Tips', [
          'Your own dice are a clue: with 15 dice out, about a third show any given face (counting wild 1s).',
          'Bluff with confidence. Push the bid onto someone who has to either raise or call.'
        ]]
      ]
    },
    sketchy: {
      name: 'Sketchy',
      players: '4\u201310 players',
      goal: 'Artists: catch the Fake. Fake: blend in, or guess the word if you get caught.',
      sections: [
        ['Setup', [
          'Everyone sees the category. Everyone except one player also sees the secret word.',
          'The Fake only knows the category. Tap your card to check yours.',
          'Each player gets their own colour. The Fake never goes first.'
        ]],
        ['Drawing', [
          'Take turns adding ONE continuous line to the shared picture. Lift your finger and your turn is over.',
          'A stray tap doesn\u2019t count. You just try again.',
          'Go around the table 1\u20133 times (host picks).',
          'Artists: prove you know the word without making it obvious. Fake: fake it.'
        ]],
        ['The vote', [
          'Everyone votes for who they think the Fake is. You can change your vote until everyone\u2019s in.',
          'If the most votes land on an Artist, or it\u2019s a tie, the Fake wins.',
          'If the Fake is caught, they get 15 seconds to pick the word from 8 options. Right pick = the Fake still wins.'
        ]]
      ]
    },
    lying: {
      name: 'Lying C*nt',
      players: '3+ players (best with 5\u20139)',
      goal: 'Find the one player holding the striped ball, or, if it\u2019s you, survive.',
      sections: [
        ['Setup', [
          'Everyone gets a plain yellow ball. One player secretly gets the striped ball.',
          'Tap your card to peek at your ball. It hides again after a few seconds.'
        ]],
        ['Each round', [
          'Talk. Accuse. Defend. Lie.',
          'Vote someone out. Most votes is out. A tie means nobody goes and you talk again.',
          'Their ball is revealed to everyone with a dramatic drop: plain or striped.'
        ]],
        ['Winning', [
          'Everyone else wins the moment the striped ball is voted out.',
          'The striped ball wins by surviving to the final 2.'
        ]]
      ]
    },
    scatter: {
      name: 'Scattergories',
      players: '2+ players (best with 4\u20138)',
      goal: 'Score the most points with answers nobody else thought of, and defend them.',
      sections: [
        ['Writing', [
          'Each round the app rolls a letter and deals 10 categories.',
          'Type one answer per category that starts with that letter, before the timer runs out. Answers stay hidden.',
          '\u201cThe\u201d, \u201cA\u201d and \u201cAn\u201d at the start don\u2019t count against you.',
          'Tap \ud83c\udfb2 to mark up to 2 answers as a Stretch: a gamble on something debatable.',
          'Tap \u201cI\u2019m done\u201d when finished. When everyone\u2019s done (or time\u2019s up), phones buzz and review starts.'
        ]],
        ['Review & challenges', [
          'The app shows one category at a time with everyone\u2019s answers.',
          'Wrong letter = 0, automatically. The same answer as someone else = 0 for both.',
          'Think an answer doesn\u2019t fit? Tap \u2694\ufe0f Challenge. The author argues their case out loud. You get 3 challenges per round, so pick your battles.',
          'Everyone except the author votes \ud83d\udc4d Allow or \ud83d\udc4e Kill. More \ud83d\udc4e than \ud83d\udc4d kills it. Ties go to the author.',
          'The host moves to the next category, and can close a vote if someone\u2019s away.'
        ]],
        ['Scoring', [
          'Unique answer that survives: 1 point.',
          'Stretch that survives (challenged or not): 2 points.',
          'Stretch that gets killed: \u22121 point. Regular answer killed: 0.',
          'Most points after all rounds wins.'
        ]],
        ['Tips', [
          'Stretch answers you can defend with a straight face.',
          'Challenge the bold ones. Every Stretch you kill costs them a point.'
        ]]
      ]
    },
    werewolf: {
      name: 'Werewolf',
      players: '5+ players \u00b7 the app is the narrator',
      goal: 'Village: find and vote out every Werewolf. Werewolves: eliminate villagers until you equal them.',
      sections: [
        ['Roles', [
          '\ud83d\udc3a Werewolves (1\u20133): pick someone to eliminate each night. They know each other.',
          '\ud83d\udd2e Seer: each night, check one player to learn if they\u2019re a Werewolf.',
          '\ud83e\ude7a Doctor: each night, protect one player (yourself allowed, not the same person twice in a row).',
          '\ud83d\udc3a\ud83d\udc51 Alpha Wolf (optional, 7+ players): one wolf is secretly the Alpha. Once per game, from night 2 on, the Alpha can switch the night\u2019s pick from Kill to Convert. The victim turns into a wolf instead of dying, and the village just sees a quiet night. The rest of the pack isn\u2019t told until the new wolf shows up. If the Doctor protects the target, the convert fails (still used up). Penalty: the next day the Alpha still votes like everyone else, but their vote secretly doesn\u2019t count. Only the Alpha is told.',
          '\u271d\ufe0f Priest (optional): a villager. If the wolves kill the Priest on night 1, nobody dies: the Priest becomes a wolf and one random wolf becomes a villager. The village just sees a quiet night. After night 1, the Priest is an ordinary villager.',
          '\ud83e\uddd1\u200d\ud83c\udf3e Villagers: no power \u2014 just your wits.'
        ]],
        ['Night', [
          'Everyone taps something on their phone, so nobody can tell who has a power. Villagers mark who they suspect.',
          'Werewolves must ALL pick the same player. They see each other\u2019s picks live and have a private Pack chat (tap-only: "Go for Sam", "Riley is the Doctor?", "Agreed \ud83d\udc4d"\u2026).',
          'Hunt timer (host setting, default 45s): when it runs out the night ends. If the pack still hasn\u2019t agreed, the hunt fails and nobody dies \u2014 the village just sees a quiet night.',
          'The night ends early once everyone has tapped and the pack agrees (or the host ends it).'
        ]],
        ['Day', [
          'Dawn reveals who died (not their role), or that the Doctor saved someone. The village\u2019s top suspect is announced too.',
          'Discuss, then vote. Most votes is out. Tie or skip = nobody. Roles of dead players stay secret until the game ends.',
          'Dead players stay quiet.'
        ]],
        ['Winning', [
          'Village wins when every Werewolf is gone.',
          'Werewolves win when they equal the number of villagers.'
        ]]
      ]
    },
    calledshot: {
      name: 'Called Shot',
      players: '2+ players \u00b7 on the shuffleboard machine',
      goal: 'Score the most points by hitting your called shots and reading everyone else.',
      sections: [
        ['Each turn', [
          'The shooter secretly calls a spot on their phone (Bocce, Bullseye, Shuffleboard or ShuffleAlley spots).',
          'Everyone else bets: will they HIT or MISS? They don\u2019t know what was called.',
          'The shooter throws, then honestly taps "I hit it" or "I missed". The call is revealed to everyone.'
        ]],
        ['Scoring', [
          'Shooter: +2 for a hit, plus +1 for every person who bet wrong.',
          'Bettors: +1 for a correct bet.',
          'Call easy spots and people bet HIT. Call hard ones and they bet MISS. Mind games!'
        ]],
        ['End', [
          'Everyone shoots the number of times the host set. Highest score wins.'
        ]]
      ]
    },
    target: {
      name: 'Hit the Number',
      players: '3+ players \u00b7 played on the shuffleboard machine (Bocce, Bullseye, Shuffleboard, ShuffleAlley)',
      goal: 'Crew: aim for the secret target and spot the Imposter. Imposter: blend in without knowing the target.',
      sections: [
        ['Setup', [
          'The host picks which game you\u2019re playing. The secret target is one of that game\u2019s scoring spots (0 is always possible): Bocce 0\u201350, Bullseye Front/Back 1\u20133 + dartboard, Shuffleboard 10 / 8 L-R / 7 L-R / \u221210, ShuffleAlley 0\u20133.',
          'Everyone gets the same secret target, except the Imposter, who gets nothing.',
          'Press and hold your card to see it. Don\u2019t say your target out loud.'
        ]],
        ['Play', [
          'Play the real game. Aim for your target.',
          'The Imposter has to guess what everyone is aiming for and act natural.',
          'Watch for anyone who seems to be playing for a different score.'
        ]],
        ['Vote', [
          'When the game ends, the host opens the vote. Everyone votes for who they think was the Imposter.',
          'Wrong person or a tie = Imposter wins.',
          'If the Imposter is caught, they pick one guess from the list of targets. Right = they steal the win.'
        ]]
      ]
    },
    clue: {
      name: 'Clue',
      players: '3\u20136 players \u00b7 about 15\u201325 min',
      goal: 'Be the first to work out who did it, with what, and where.',
      sections: [
        ['Setup', [
          'The app secretly picks one suspect, one weapon and one room. That\u2019s the answer.',
          'All the other cards are dealt to the players. Your cards are NOT the answer \u2014 use them to rule things out.',
          'Your Detective notes cross off your own cards automatically.'
        ]],
        ['Your turn', [
          'Pick a room to search (not the same one as your last turn), then name a suspect and a weapon.',
          'The app checks the next players in order. The first one holding any of those cards must show you one \u2014 only you see which.',
          'Everyone else just sees who showed you a card. Cards shown to you are crossed off in your notes automatically.',
          'If nobody can disprove it, those cards are either in your own hand or the answer.'
        ]],
        ['Winning', [
          'When you think you know, tap Final accusation on your turn (before or after suggesting).',
          'Right = you win. Wrong = you\u2019re out, but you still have to show cards when asked.',
          'If everyone else is out, the last detective standing wins.'
        ]],
        ['Tips', [
          'Read the Case log: if someone couldn\u2019t disprove a suggestion, they hold none of those cards.',
          'Suggest cards from your own hand to trick other players.',
          'Tap cards in your notes to mark \u2717 (ruled out) or ? (suspicious).'
        ]]
      ]
    },
  };

  function close() {
    const o = document.getElementById('help-overlay');
    if (o) o.remove();
  }

  // games: list of game ids to show as tabs; first one is selected
  A.showHelp = function (games, selected) {
    close();
    const ids = (games || Object.keys(HELP)).filter(g => HELP[g]);
    let current = selected && HELP[selected] ? selected : ids[0];
    const overlay = el('div', { class: 'help-overlay', id: 'help-overlay', onclick: (e) => { if (e.target === overlay) close(); } });
    const sheet = el('div', { class: 'help-sheet' });
    overlay.appendChild(sheet);

    function draw() {
      sheet.innerHTML = '';
      const h = HELP[current];
      const head = el('div', { class: 'help-head' }, [
        el('div', {}, [el('div', { class: 'help-kicker', text: 'How to play' }), el('h2', { text: h.name })]),
        el('button', { class: 'leave-btn', text: 'Close', onclick: close })
      ]);
      sheet.appendChild(head);
      if (ids.length > 1) {
        const tabs = el('div', { class: 'diff-tabs help-tabs' });
        ids.forEach(g => tabs.appendChild(el('button', { class: g === current ? 'active' : '', text: HELP[g].name, onclick: () => { current = g; draw(); sheet.scrollTop = 0; } })));
        sheet.appendChild(tabs);
      }
      sheet.appendChild(el('div', { class: 'help-meta', text: h.players }));
      sheet.appendChild(el('p', { class: 'help-goal', text: h.goal }));
      h.sections.forEach(([title, items]) => {
        sheet.appendChild(el('div', { class: 'help-section-title', text: title }));
        const ul = el('ul', { class: 'help-list' });
        items.forEach(t => ul.appendChild(el('li', { class: t.startsWith('•') ? 'sub' : '', text: t.replace(/^•\s*/, '') })));
        sheet.appendChild(ul);
      });
      sheet.appendChild(el('button', { class: 'primary', text: 'Got it', onclick: close }));
    }
    draw();
    document.body.appendChild(overlay);
  };

  A.HELP_GAMES = Object.keys(HELP);
})();
