/* Roost rules engine and computer players. No page code here, so a website,
   an Android app or a game server can all use this same file.

   Seats are 0-3 clockwise. A card is a string: "bird", or a colour letter and
   a number, such as "r14". The game is changed only through act(). */
(function (root) {
  const COLORS = ['k', 'r', 'y', 'g'];
  const NUMBERS = [1, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
  const DEFAULTS = {
    target: 1000,      // points to win
    spread: false,     // true: the game also ends early, once first and last are spreadBy points apart
    spreadBy: 1000,
    lastHand: 20,      // points for taking the last hand: 20 (200 a round) or 0 (180 a round)
    kittyTo: 'bidder', // who gets the points thrown out: 'bidder', or 'last' for whoever takes the last hand
    scoreBid: false,   // true: a bidder who makes it scores the bid. false: everything they took
    mustTake: false,   // true: only the bidder can win at the end of a round, even if someone else is higher
    partnerTrump: true, // set partners only. true: the bidder may let their partner call trump
    openKitty: false,  // true: everyone sees the kitty before the bidder picks it up
    kittySeconds: 7,   // and for how long
    check: 'take',     // set partners only. 'take': a check takes the bid from your partner at the same amount.
                       // 'stay': a check is a pass that lets you bid again if someone raises. 'off': no checking.
    moon: 'before',    // shooting the moon: 'before' seeing the kitty only, 'after' (before or after), or 'off'
    redeal: { on: true, points: 5, high: 12, join: 'or' },   // a hand this poor may ask for a new deal
    birdRank: 'mid',   // 'mid' (between 10 and 11), 'high' or 'low'
    partners: 'set',   // 'set': the player across. 'call': whoever holds the card the bidder calls
    shortDeck: false,  // true: play without the 6s, 7s and 8s, so 7 cards each instead of 10
    step: 5
  };
  const DECK = ['bird', ...COLORS.flatMap(c => NUMBERS.map(n => c + n))];

  const SHORT_DECK = DECK.filter(c => !['6', '7', '8'].includes(c.slice(1)));
  const deckOf = cfg => cfg.shortDeck ? SHORT_DECK : DECK;
  const handSize = cfg => cfg.shortDeck ? 7 : 10;           // the kitty is 5 either way

  const num = c => +c.slice(1);
  const POINTS = Object.fromEntries(DECK.map(c => [c, c === 'bird' ? 20 : ({ 1: 15, 14: 10, 10: 10, 5: 5 })[num(c)] || 0]));
  const RANKS = Object.fromEntries(DECK.map(c => [c, num(c) === 1 ? 15 : num(c)]));   // the 1 is high
  const BIRD_RANKS = { mid: 10.5, high: 99, low: 0 };
  const points = c => POINTS[c];
  const suit = (c, trump) => c === 'bird' ? trump : c[0];
  const rank = (c, cfg) => c === 'bird' ? BIRD_RANKS[cfg.birdRank] ?? BIRD_RANKS.mid : RANKS[c];
  const sum = (cards) => cards.reduce((t, c) => t + points(c), 0);
  const maxBid = g => 180 + g.cfg.lastHand;
  // Extra points that go with the last hand.
  const lastPoints = (cfg, thrown) => cfg.lastHand + (cfg.kittyTo === 'last' ? thrown : 0);
  function poor(hand, cfg) {
    const q = cfg.redeal;
    if (!q || !q.on) return false;
    const few = sum(hand) <= q.points, low = Math.max(...hand.map(c => rank(c, cfg))) <= q.high;
    return q.join === 'and' ? few && low : few || low;
  }
  const isCall = x => x.cfg.partners === 'call';
  // Half the points, to a multiple of 5: +175 gives +90 and -175 gives -85.
  const half = n => Math.ceil(n / 10) * 5 || 0;
  const share = (n, players) => Math.ceil(n / players / 5) * 5 || 0;
  const next = seat => (seat + 1) % 4;
  const MOON = 400;
  // When a set partner lays down their hand, play skips their seat and a hand has three cards.
  const after = (seat, sits) => next(seat) === sits ? next(next(seat)) : next(seat);
  const size = sits => sits === null || sits === undefined ? 4 : 3;

  function shuffle(a, rnd = Math.random) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function legal(hand, trick, trump) {
    if (!trick.length) return hand.slice();
    const led = suit(trick[0].card, trump);
    const same = hand.filter(c => suit(c, trump) === led);
    return same.length ? same : hand.slice();
  }

  // The play that is taking the hand so far.
  function winning(trick, trump, cfg) {
    let best = trick[0];
    for (const p of trick.slice(1)) {
      const a = suit(p.card, trump), b = suit(best.card, trump);
      if (a === b ? rank(p.card, cfg) > rank(best.card, cfg) : a === trump) best = p;
    }
    return best;
  }

  /* Which side each seat is on, as far as x shows. x can be the full game or one player's view.
     Set partners: seats 0 and 2 are side 0, seats 1 and 3 are side 1.
     Call partner: the bidder and partner are side 0, the others side 1, and null means not known yet. */
  function partner(x) {
    if (!x.called) return null;
    const p = [...x.tricks.flatMap(k => k.plays), ...x.trick].find(q => q.card === x.called);
    if (p) return p.seat;
    const i = (x.claim ? x.claim.hands : x.hands).findIndex(h => h && h.includes(x.called));
    return i < 0 ? null : i;
  }
  const shown = x => !x.called || [...x.tricks.flatMap(k => k.plays), ...x.trick].some(q => q.card === x.called);
  const sides = (bidder, mate) => [0, 1, 2, 3].map(i => i === bidder || i === mate ? 0 : 1);
  // What one seat knows before the called card is played: the partner knows, the others do not.
  // A bidder who called their own card is alone, and only they know it: then mate is the bidder.
  const seesSides = (seat, bidder, mate) => seat === mate ? sides(bidder, mate) : [0, 1, 2, 3].map(i => i === bidder ? 0 : i === seat ? 1 : null);
  function teams(x) {
    if (!isCall(x)) return [0, 1, 0, 1];
    const b = x.high && x.high.seat, p = partner(x);
    return p === null ? seesSides(x.me === undefined ? b : x.me, b, -1) : sides(b, p);
  }
  const mateOf = (team, bidder) => { const i = team.findIndex((t, s) => t === 0 && s !== bidder); return i < 0 ? bidder : i; };
  const allied = (team, a, b) => team[a] !== null && team[a] === team[b];

  /* ---------- game ---------- */

  function newGame(cfg = {}, dealer = 3, rnd) {
    cfg = { ...DEFAULTS, ...cfg };
    return deal({ cfg, scores: cfg.partners === 'call' ? [0, 0, 0, 0] : [0, 0], history: [], round: 0, dealer: (dealer + 3) % 4 }, rnd);
  }

  function deal(g, rnd) {
    const again = g.phase === 'thrownIn';                 // a redeal: same dealer, same round
    const d = shuffle(deckOf(g.cfg).slice(), rnd), H = handSize(g.cfg), dealer = again ? g.dealer : next(g.dealer);
    const n = {
      cfg: g.cfg, scores: g.scores, history: g.history, round: g.round + (again ? 0 : 1), dealer, reads: g.reads || null, sly: g.sly || null,
      phase: 'bid', turn: next(dealer),
      hands: [0, 1, 2, 3].map(i => d.slice(i * H, i * H + H)),
      kitty: d.slice(4 * H),
      bids: [], passed: [false, false, false, false], checked: [false, false, false, false], high: null,
      trump: null, called: null, asked: null, moon: false, sits: null, shown: null, given: null, laid: [], discards: [], trick: [], tricks: [], result: null
    };
    // Anyone with a poor enough hand decides, before the bidding, whether to ask for a new deal.
    n.asking = [1, 2, 3, 4].map(k => (dealer + k) % 4).filter(s => poor(n.hands[s], n.cfg));
    if (n.asking.length) { n.phase = 'redeal'; n.turn = n.asking[0]; }
    return n;
  }

  const minBid = g => g.high ? g.high.amount + g.cfg.step : 0;

  const canMoon = g => (g.phase === 'bid' && ['before', 'after'].includes(g.cfg.moon)) || (g.phase === 'kitty' && g.cfg.moon === 'after' && !g.moon && !g.asked);
  // After picking up the kitty, the bidder may ask their partner to call trump. They throw out cards once they know it.
  const canAsk = g => g.phase === 'kitty' && !!g.cfg.partnerTrump && !isCall(g) && !g.moon && !g.asked;
  // How many cards the bidder throws out: 5, or 6 with a card from their partner.
  const toThrow = g => !g.high ? 5 : g.hands[g.high.seat].length - handSize(g.cfg);

  // You may check on your first bid, when your partner holds the bid and the player on your right has passed.
  function canCheck(g) {
    const s = g.turn;
    return g.phase === 'bid' && !isCall(g) && ['take', 'stay'].includes(g.cfg.check) && !!g.high && g.high.seat === (s + 2) % 4
      && g.passed[(s + 3) % 4] && !g.bids.some(b => b.seat === s);
  }

  // Returns a new game state, or throws if the move breaks the rules.
  function act(g, seat, move, rnd) {
    g = JSON.parse(JSON.stringify(g));
    const no = why => { throw new Error(why); };
    if (move.type === 'nextRound') {
      if (!['roundOver', 'passedOut', 'thrownIn'].includes(g.phase)) no('The round is not over');
      return deal(g, rnd);
    }
    if (move.type === 'arrange') {                        // allowed at any time: it is only your own hand
      const h = g.hands[seat], o = move.hand || [];
      if (o.length !== h.length || new Set(o).size !== o.length || o.some(c => !h.includes(c))) no('Those are not your cards');
      g.hands[seat] = o.slice();
      return g;
    }
    if (g.turn !== seat) no('It is not your turn');

    if (g.phase === 'redeal') {
      if (move.type !== 'redeal') no('Ask for a redeal or keep your hand');
      if (move.yes) { g.phase = 'thrownIn'; g.turn = null; g.thrown = { seat, hand: g.hands[seat] }; return g; }
      g.asking = g.asking.slice(1);
      if (g.asking.length) g.turn = g.asking[0]; else { g.phase = 'bid'; g.turn = next(g.dealer); }
      return g;
    }

    if (move.type === 'moon') {
      if (!canMoon(g)) no('You cannot shoot the moon now');
      const seen = g.phase === 'kitty';                   // the kitty is already in hand
      if (!seen) { g.high = { seat, amount: maxBid(g) }; g.bids.push({ seat, amount: maxBid(g), moon: true }); }
      g.high.moon = g.moon = true;
      if (isCall(g)) { if (!seen) g.hands[seat].push(...g.kitty); g.phase = 'kitty'; } else { g.phase = 'show'; g.seen = seen; }
      g.turn = seat;
      return g;
    }

    if (move.type === 'ask') {
      if (!canAsk(g)) no('You cannot ask your partner now');
      g.phase = 'ask'; g.turn = (seat + 2) % 4;
      return g;
    }
    if (g.phase === 'ask') {
      if (move.type !== 'color' || !COLORS.includes(move.trump)) no('Choose a trump color');
      g.asked = move.trump; g.phase = 'kitty'; g.turn = g.high.seat;
      return g;
    }

    // Set partners: show your partner one card, and they give you the best card they have.
    if (g.phase === 'show') {
      if (move.type !== 'show' || !g.hands[seat].includes(move.card)) no('Show your partner one of your cards');
      g.shown = move.card; g.phase = 'give'; g.turn = (seat + 2) % 4;
      return g;
    }
    if (g.phase === 'give') {
      if (move.type !== 'give' || !g.hands[seat].includes(move.card)) no('Give your partner one of your cards');
      const to = g.high.seat;
      g.given = move.card; g.sits = seat;
      g.laid = g.hands[seat].filter(c => c !== move.card); g.hands[seat] = [];
      g.hands[to].push(move.card, ...(g.seen ? [] : g.kitty));
      g.phase = 'kitty'; g.turn = to;
      return g;
    }

    if (g.phase === 'bid') {
      if (move.type === 'pass') {
        g.passed[seat] = true;
        g.bids.push({ seat, amount: null });
      } else if (move.type === 'bid') {
        const a = move.amount;
        if (!Number.isInteger(a) || a % g.cfg.step || a < minBid(g) || a > maxBid(g)) no('That bid is not allowed');
        g.high = { seat, amount: a };
        g.bids.push({ seat, amount: a });
        g.checked = [false, false, false, false];          // a raise lets anyone who checked bid again
        if (a === maxBid(g)) g.passed = g.passed.map((p, i) => i !== seat);
      } else if (move.type === 'check') {
        if (!canCheck(g)) no('You cannot check now');
        if (g.cfg.check === 'take') { g.high = { seat, amount: g.high.amount }; g.bids.push({ seat, amount: g.high.amount, check: true }); }
        else { g.checked = g.checked || [false, false, false, false]; g.checked[seat] = true; g.bids.push({ seat, amount: null, check: true }); }
      } else no('Bid or pass');
      const left = [0, 1, 2, 3].filter(i => !g.passed[i] && !(g.checked && g.checked[i]));
      if (!left.length) { g.phase = 'passedOut'; g.turn = null; return g; }
      if (left.length === 1 && g.high) {
        g.phase = 'kitty'; g.turn = g.high.seat;
        g.hands[g.turn].push(...g.kitty);
        return g;
      }
      do g.turn = next(g.turn); while (g.passed[g.turn] || (g.checked && g.checked[g.turn]));
      return g;
    }

    if (g.phase === 'kitty') {
      const d = move.discards || [], hand = g.hands[seat];
      if (move.type !== 'trump' || !COLORS.includes(move.trump)) no('Choose a trump color');
      if (g.asked && move.trump !== g.asked) no('Your partner already called trump');
      if (d.length !== toThrow(g) || new Set(d).size !== d.length || d.some(c => !hand.includes(c))) no(`Throw out exactly ${toThrow(g)} cards`);
      if (isCall(g)) {
        if (!deckOf(g.cfg).includes(move.call) || d.includes(move.call)) no('You cannot call a card you threw out');
        g.called = move.call;
      }
      g.hands[seat] = hand.filter(c => !d.includes(c));
      g.discards = d; g.trump = move.trump; g.phase = 'play';
      return g;
    }

    if (g.phase === 'play' && move.type === 'claim') {
      if (!canClaim(view(g, seat))) no('You are not certain to take the rest');
      g.claim = { seat, hands: g.hands };
      g.hands = [[], [], [], []];
      finish(g);
      return g;
    }

    if (g.phase === 'play') {
      if (move.type !== 'play' || !legal(g.hands[seat], g.trick, g.trump).includes(move.card)) no('You must follow the color that was led');
      // Everyone at the table can see where in the hand a card came from.
      const from = g.hands[seat].indexOf(move.card), of = g.hands[seat].length;
      g.hands[seat] = g.hands[seat].filter(c => c !== move.card);
      g.trick.push({ seat, card: move.card, from, of });
      if (g.trick.length < size(g.sits)) { g.turn = after(seat, g.sits); return g; }
      const w = winning(g.trick, g.trump, g.cfg).seat;
      g.tricks.push({ winner: w, plays: g.trick });
      g.trick = []; g.turn = w;
      if (g.tricks.length === handSize(g.cfg)) finish(g);
      return g;
    }
    no('The round is over');
  }

  // Points each side holds now, with thrown-out cards going to the bidder or with the last hand.
  function taken(g) {
    const t = [0, 0], team = teams(g);
    g.tricks.forEach((k, i) => { t[team[k.winner]] += sum(k.plays.map(p => p.card)) + (i === handSize(g.cfg) - 1 ? lastPoints(g.cfg, sum(g.discards)) : 0); });
    if (g.high && g.cfg.kittyTo !== 'last') t[team[g.high.seat]] += sum(g.discards);
    if (g.claim) t[team[g.claim.seat]] += sum(g.claim.hands.flat()) + lastPoints(g.cfg, sum(g.discards));
    return t;
  }

  function finish(g) {
    learn(g); learnLead(g);
    const got = taken(g), team = teams(g), b = team[g.high.seat], made = g.moon ? g.tricks.every(k => team[k.winner] === b) && (!g.claim || team[g.claim.seat] === b) : got[b] >= g.high.amount;
    const bidders = g.moon ? (made ? MOON : -MOON) : made ? (g.cfg.scoreBid ? g.high.amount : got[b]) : -g.high.amount, others = got[1 - b], alone = isCall(g) && partner(g) === g.high.seat;
    // Call partner: the bidder scores in full, the partner half, and the others split what they took.
    // A bidder who called their own card has no partner and plays against all three.
    const change = isCall(g)
      ? [0, 1, 2, 3].map(i => i === g.high.seat ? bidders : team[i] === b ? half(bidders) : alone ? share(others, 3) : half(others))
      : [0, 1].map(t => t === b ? bidders : others);
    g.scores = g.scores.map((s, i) => s + change[i]);
    g.result = { bidder: g.high.seat, bid: g.high.amount, trump: g.trump, got, made, change };
    if (isCall(g)) { g.result.called = g.called; g.result.partner = alone ? null : partner(g); if (alone) g.result.alone = true; }
    if (g.moon) g.result.moon = true;
    g.history.push({ ...g.result, scores: g.scores.slice() });
    g.turn = null;
    const top = Math.max(...g.scores), low = Math.min(...g.scores), lead = g.scores.filter(x => x === top).length === 1 ? g.scores.indexOf(top) : null;
    let winners = [];
    // Win by taking the bid: only the bidding side can win. In call partner that is the bidder alone,
    // because only one person wins the game.
    if (g.cfg.mustTake) winners = [isCall(g) ? g.high.seat : b].filter(i => g.scores[i] >= g.cfg.target);
    // Otherwise the highest score wins, and a tie for the lead plays on.
    else if (top >= g.cfg.target && lead !== null) winners = [lead];
    // A runaway game ends early, whoever took the bid.
    const early = !winners.length && g.cfg.spread && lead !== null && top - low >= (g.cfg.spreadBy || 1000);
    if (early) { winners = [lead]; g.early = true; }
    const winner = winners.length ? winners[0] : null;
    g.phase = winner === null ? 'roundOver' : 'gameOver';
    if (winner !== null) { g.winner = winner; g.winners = winners; }
  }

  // The colours each player has shown they are out of.
  function outOf(v) {
    const out = [0, 1, 2, 3].map(() => new Set());
    for (const plays of [...v.tricks.map(k => k.plays), v.trick]) {
      if (!plays.length) continue;
      const led = suit(plays[0].card, v.trump);
      plays.forEach(p => { if (suit(p.card, v.trump) !== led) out[p.seat].add(led); });
    }
    return out;
  }

  /* True when the player on lead is certain to take every hand that is left, in any order, judged only
     from what that player can know: their cards, the cards played, and who is out of what. */
  function canClaim(v) {
    const hand = v.hands[v.me], T = v.trump;
    if (v.phase !== 'play' || v.turn !== v.me || v.trick.length || hand.length < 2) return false;
    const seen = new Set([...hand, ...(v.discards || []), ...v.tricks.flatMap(k => k.plays.map(p => p.card))]), out = outOf(v);
    const theirs = deckOf(v.cfg).filter(c => !seen.has(c) && [0, 1, 2, 3].some(s => s !== v.me && s !== v.sits && !out[s].has(suit(c, T))));
    const mine = s => hand.filter(c => suit(c, T) === s).map(c => rank(c, v.cfg)).sort((a, b) => b - a);
    const left = s => theirs.filter(c => suit(c, T) === s).map(c => rank(c, v.cfg));
    // Whatever order they are played in: each card must beat everything left in its color,
    // and there must be no trump out if any of them is not trump.
    if (hand.some(c => suit(c, T) !== T) && left(T).length) return false;
    return COLORS.every(s => { const top = Math.max(-1, ...left(s)); return mine(s).every(x => x > top); });
  }

  /* ---------- how a hand is held: index 0 is the holder's own left ---------- */

  // Each bot has its own habit, set by its name and level, so it is the same every time.
  function habit(name, level) {
    let h = 2166136261;
    for (const c of `${name}|${level}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    const rnd = () => { h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    return { loose: rnd() < .15, colors: shuffle(COLORS.slice(), rnd), highLeft: rnd() < .5, birdLeft: rnd() < .5 };
  }
  function tidy(hand, how) {
    if (how.loose) return hand.slice();
    const plain = hand.filter(c => c !== 'bird').sort((a, b) => how.colors.indexOf(a[0]) - how.colors.indexOf(b[0]) || (how.highLeft ? 1 : -1) * (RANKS[b] - RANKS[a]));
    return !hand.includes('bird') ? plain : how.birdLeft ? ['bird', ...plain] : [...plain, 'bird'];
  }

  /* ---------- reading hands from where the cards come from ----------
     Nobody knows how another player holds their cards, or whether they sort them at all.
     So every way of sorting is kept as a guess with a weight, next to "no order", and each
     card seen leaving a hand makes some guesses likelier and others less. Only public
     facts are used: which card was played, and its place in the hand. */
  const ORDERS = [];
  (function add(p) { if (p.length === 4) ORDERS.push(p); else for (let c = 0; c < 4; c++) if (!p.includes(c)) add([...p, c]); })([]);
  const WAYS = [];                                        // colour order, direction, place of the Bird
  for (const p of ORDERS) for (const high of [true, false]) for (const bird of ['left', 'right', 'trump']) {
    WAYS.push({ before: [0, 1, 2, 3].map(c => p.slice(0, p.indexOf(c))), high, bird });
  }
  const NO_ORDER = WAYS.length;
  const OPEN_MIND = [...WAYS.map(() => .65 / WAYS.length), .35];

  // How well each way of sorting (and no order, last) explains one player's plays from this hand.
  function explain(hand, plays, trump, cfg) {
    const like = new Array(NO_ORDER + 1).fill(1), T = COLORS.indexOf(trump), RR = rank('bird', cfg);
    const held = [[], [], [], []];
    let bird = 0;
    for (const c of hand) if (c === 'bird') bird = 1; else held[COLORS.indexOf(c[0])].push(RANKS[c]);
    for (const { card, from, of } of plays) {
      const isBird = card === 'bird', a = isBird ? T : COLORS.indexOf(card[0]), x = isBird ? RR : RANKS[card];
      if (from !== undefined) {
        const above = held[a].filter(y => y > x).length, below = held[a].filter(y => y < x).length, slip = .11 / of;
        for (let w = 0; w < NO_ORDER; w++) {
          const { before, high, bird: at } = WAYS[w];
          let i = high ? above : below;
          for (const b of before[a]) i += held[b].length;
          if (isBird) { if (at === 'left') i = 0; else if (at === 'right') i = of - 1; }
          else if (bird && (at === 'left' || (at === 'trump' && (before[a].includes(T) || (T === a && (high ? RR > x : RR < x)))))) i++;
          const d = Math.abs(i - from);
          like[w] *= (d === 0 ? .75 : d === 1 ? .07 : 0) + slip;   // people misplace cards, so never rule a way out
        }
        like[NO_ORDER] *= 1 / of;
      }
      if (isBird) bird = 0; else held[a].splice(held[a].indexOf(x), 1);
    }
    return like;
  }

  const playsBy = (g, seat) => [...g.tricks.flatMap(k => k.plays), ...g.trick].filter(p => p.seat === seat);

  // After a round every card is known, so everyone has a better idea of each player's habits.
  // Part of the open mind always comes back, because people change how they hold their cards.
  function learn(g) {
    g.reads = [0, 1, 2, 3].map(s => {
      const plays = playsBy(g, s), hand = [...plays.map(p => p.card), ...(g.claim ? g.claim.hands[s] : [])];
      const old = (g.reads && g.reads[s]) || OPEN_MIND, now = explain(hand, plays, g.trump, g.cfg).map((x, i) => x * old[i]);
      const total = now.reduce((a, b) => a + b, 0);
      return now.map((x, i) => +(.75 * x / total + .25 * OPEN_MIND[i]).toFixed(5));
    });
  }

  /* ---------- does a low trump lead mean the bidder lacks the 1? ----------
     Some players with the 1 lead it at once, and some lead low to draw it out. Every card is known
     after a round, so everyone can remember which kind each player is: [led it, held it back]. */
  const firstTrump = (g, seat) => { const k = [...g.tricks.map(t => t.plays), g.trick].find(t => t.length && t[0].seat === seat && suit(t[0].card, g.trump) === g.trump); return k ? k[0].card : null; };
  function learnLead(g) {
    const s = g.high.seat, one = g.trump + '1', c = firstTrump(g, s), had = playsBy(g, s).some(p => p.card === one) || !!(g.claim && g.claim.hands[s].includes(one));
    if (!c || !had) return;
    g.sly = (g.sly || [0, 1, 2, 3].map(() => [0, 0])).map((x, i) => i === s ? [x[0] + (c === one), x[1] + (c !== one)] : x);
  }
  // The chance that the bidder holds the trump 1, for someone who has not seen it. Null if that says nothing useful.
  const HAS_ONE = .8;                                     // bid winners held it in 81% of test rounds
  function bidderHasOne(v) {
    const b = v.high.seat, one = v.trump + '1';
    if (b === v.me || v.asked || v.called === one) return null;
    const c = firstTrump(v, b);
    if (!c) return HAS_ONE;
    const [led, held] = (v.sly && v.sly[b]) || [0, 0], back = (held + 1) / (led + held + 3), low = rank(c, v.cfg) < 11;
    // Without the 1, a low lead and a high one are about as likely. Holding it back, most lead low.
    const has = HAS_ONE * back * (low ? .8 : .2), not = (1 - HAS_ONE) * (low ? .45 : .55);
    return has / (has + not);
  }

  // Everything one player is allowed to see. Send this, never the full state, to a player.
  function view(g, seat) {
    const v = JSON.parse(JSON.stringify(g)), open = ['roundOver', 'gameOver'].includes(g.phase);
    v.me = seat;
    v.counts = g.hands.map(h => h.length);
    v.hands = v.hands.map((h, i) => i === seat ? h : null);
    if (!open) {
      if (!g.cfg.openKitty || ['redeal', 'bid', 'thrownIn', 'passedOut', 'show', 'give'].includes(g.phase)) delete v.kitty;
      if (!g.high || g.high.seat !== seat) v.discards = null;
      // The cards shown and given are between the two partners, and a laid-down hand stays face down.
      v.laidCount = (g.laid || []).length;
      if (g.sits !== seat) v.laid = null;
      if (g.moon && ![g.high.seat, (g.high.seat + 2) % 4].includes(seat)) { v.shown = null; v.given = null; }
    }
    return v;
  }

  /* ---------- computer players: they are given a view(), never the full state ---------- */

  /* Levels 1 to 5.
     1 Beginner  often plays a random card and misjudges bids
     2 Casual    sound habits, with a slip now and then
     3 Steady    remembers every card played
     4 Sharp     also tracks who is out of a color, and thinks ahead through likely deals
     5 Expert    also reads each player's bids, trump and earlier plays to judge who holds what,
                 and looks for patterns in where each player's cards come from */
  const LEVELS = ['Beginner', 'Casual', 'Steady', 'Sharp', 'Expert'];
  // How boldly a bot bids, 1 to 5: points added to what it thinks its hand is worth.
  const STYLES = ['Very careful', 'Careful', 'Normal', 'Bold', 'Very bold'];
  const BOLD = [0, -12, -6, 0, 7, 15];
  const SLIP = [0, .4, .12, 0, 0, 0];

  // Expected points for the bidding side with this 10-card hand, before the kitty.
  // Weights were fitted to 80,000 simulated rounds.
  const W = { base: 104.3, trump: 5.6, ace: 15, king: 7.6, queen: 2.3, bird: 5.4, sideAce: 9, sideKing: 2.8, short: 2.4, pts: 1 };
  function features(hand, t) {
    const tr = hand.filter(c => suit(c, t) === t), has = c => hand.includes(c) ? 1 : 0;
    const f = { base: 1, trump: tr.length, ace: has(t + 1), king: has(t + 14), queen: has(t + 13), bird: has('bird'), sideAce: 0, sideKing: 0, short: 0, pts: sum(hand) / 10 };
    for (const c of COLORS) if (c !== t) {
      const n = hand.filter(x => x[0] === c && x !== 'bird').length;
      f.sideAce += has(c + 1); f.sideKing += has(c + 14); f.short += Math.max(0, 2 - n);
    }
    return f;
  }
  // The same fit for call partner, where the bidder can call the best card they are missing.
  const WC = { base: 132.6, trump: 4.3, ace: 7, king: 4.4, queen: 2.4, bird: 5.2, sideAce: 7.5, sideKing: 2.8, short: 1.8, pts: .8 };
  // And for the short deck.
  const WS = { base: 133.2, trump: 4.2, ace: 16.4, king: 6, queen: 1.5, bird: 6, sideAce: 9.9, sideKing: 2.7, short: 2.3, pts: .1 };
  const WSC = { base: 162.2, trump: 1.9, ace: 7.6, king: 2.9, queen: 1.2, bird: 6.3, sideAce: 7.5, sideKing: 1.8, short: 2.1, pts: 0 };
  const weights = x => x.cfg.shortDeck ? (isCall(x) ? WSC : WS) : isCall(x) ? WC : W;
  const value = (hand, t, w = W) => { const f = features(hand, t); return Object.keys(w).reduce((s, k) => s + w[k] * f[k], 0); };
  const bestColor = (hand, w = W) => COLORS.map(c => [value(hand, c, w), c]).sort((a, b) => b[0] - a[0])[0];

  // The same estimate as bestColor(), in one quick pass, for use inside simulations.
  function strength(hand, W) {
    const n = { k: 0, r: 0, y: 0, g: 0 }, one = { ...n }, king = { ...n }, queen = { ...n };
    let bird = 0, pts = 0, ones = 0, kings = 0, best = 0;
    for (const c of hand) {
      pts += POINTS[c];
      if (c === 'bird') { bird = 1; continue; }
      const s = c[0], k = RANKS[c];
      n[s]++;
      if (k === 15) { one[s] = 1; ones++; } else if (k === 14) { king[s] = 1; kings++; } else if (k === 13) queen[s] = 1;
    }
    const gap = c => Math.max(0, 2 - n[c]), gaps = gap('k') + gap('r') + gap('y') + gap('g');
    for (const t of COLORS) best = Math.max(best, W.base + W.trump * (n[t] + bird) + W.ace * one[t] + W.king * king[t] + W.queen * queen[t] + W.bird * bird
      + W.sideAce * (ones - one[t]) + W.sideKing * (kings - king[t]) + W.short * (gaps - gap(t)) + W.pts * pts / 10);
    return best;
  }

  // A round worth less, or a kitty that is not safe, lowers what a hand can expect to make.
  const SHIFT = cfg => (cfg.lastHand ? 0 : -16) - (cfg.kittyTo === 'last' ? 2 : 0);

  const usualBid = v => (v.cfg.shortDeck ? 155 : 140) + (isCall(v) ? 10 : 0) + Math.round(SHIFT(v.cfg) / 5) * 5;

  function botBid(v, level, rnd = Math.random, style = 3) {
    const [est] = bestColor(v.hands[v.me], weights(v)), shift = SHIFT(v.cfg);
    return bidFor(v, est + shift + BOLD[style] + (level > 3 ? TUNE.nerve : level === 3 ? 2 : 0) + [0, rnd() * 50 - 32, rnd() * 30 - 16, rnd() * 16 - 5, rnd() * 10 + 1, rnd() * 8 + 1][level], level);
  }

  // Sharp and Expert open higher when checking is allowed: it shuts out the other side,
  // and a partner with a better hand can still take the bid without paying more for it.
  // nerve: how far above a hand's usual points they will go. Bidding 6 to 10 higher won them about
  // 8 points a round in tests, though they go down a little more often.
  // heavy: how much more trump the player who named it is imagined to hold. one: guess who has the trump 1.
  // up: go higher readily on a hand that is still open. Together they won 3 to 4 points a round over the bots before them.
  const TUNE = { open: 15, take: 10, sure: 1, firm: 3, flead: 2, pull: 2, fullHigh: 1, shortHigh: 2.5, keep: 1, nerve: 8, cover: 1, tell: 1, high: 1, big: 1, lead: 1, risk: .45, one: 1, heavy: 5, up: 2 };
  function bidFor(v, worth, level) {
    const lo = minBid(v), usual = usualBid(v), five = n => Math.min(maxBid(v), Math.floor(n / 5) * 5);
    const mate = !isCall(v) && v.high && v.high.seat === (v.me + 2) % 4, cap = five(mate ? worth - 15 : worth);
    if (canCheck(v)) {
      if (v.cfg.check === 'take') { if (worth >= v.high.amount + (level > 3 ? TUNE.take : 15)) return { type: 'check' }; }
      else if (cap < lo && worth >= lo - 5) return { type: 'check' };       // costs nothing, and keeps the door open
      if (v.cfg.check === 'take') return { type: 'pass' };
    }
    if (v.high) return cap >= lo ? { type: 'bid', amount: lo } : { type: 'pass' };
    const more = level > 3 && !isCall(v) && v.cfg.check === 'take' ? TUNE.open : 0;
    if (cap >= usual) return { type: 'bid', amount: Math.min(cap, usual + more) };
    // Everyone else has passed: take it cheaply with a fair hand.
    if (v.passed.filter(Boolean).length === 3 && cap >= usual - 25) return { type: 'bid', amount: usual - 40 };
    return cap >= usual - 10 ? { type: 'bid', amount: cap } : { type: 'pass' };
  }

  function chooseDiscards(hand, t, safe, count = 5) {
    const n = {};
    hand.forEach(c => { const s = suit(c, t); n[s] = (n[s] || 0) + 1; });
    // Lower means thrown out sooner. Losing point cards go first: they are safe in the kitty.
    const keep = c => {
      const s = suit(c, t);
      if (s === t) return 100 + rank(c, DEFAULTS);
      if (num(c) === 1) return 80;
      if (num(c) === 14 && hand.includes(s + 1)) return 60;
      return n[s] * 6 + num(c) / 4 - points(c) * (safe ? 1.2 : .3) + (hand.includes(s + 1) ? 4 : 0);
    };
    return hand.slice().sort((a, b) => keep(a) - keep(b)).slice(0, count);
  }

  function botKitty(v, level, rnd = Math.random) {
    const hand = v.hands[v.me];
    if (level === 5) return planKitty(v, rnd);
    const pick = COLORS.filter(t => !v.asked || t === v.asked).map(t => {
      const d = chooseDiscards(hand, t, v.cfg.kittyTo !== 'last' && !v.moon, hand.length - handSize(v.cfg));
      return { t, d, s: value(hand.filter(c => !d.includes(c)), t, weights(v)) };
    }).sort((a, b) => b.s - a.s)[0];
    return { type: 'trump', trump: pick.t, discards: pick.d, ...(isCall(v) ? { call: calls(hand, pick.t, v.cfg)[0] } : {}) };
  }

  // Cards worth calling, best first: missing high trump, then the ace of a color the bidder is long in.
  function calls(hand, t, cfg) {
    const kept = c => hand.filter(x => x[0] === c && x !== 'bird').length;
    const trumps = deckOf(cfg).filter(c => suit(c, t) === t && !hand.includes(c)).sort((a, b) => rank(b, cfg) - rank(a, cfg));
    const aces = COLORS.filter(c => c !== t && !hand.includes(c + 1)).sort((a, b) => kept(b) - kept(a)).map(c => c + 1);
    const high = trumps.filter(c => rank(c, cfg) >= 13), rest = trumps.filter(c => !high.includes(c) && c !== 'bird');
    return [...high, ...(hand.includes('bird') ? [] : ['bird']), ...aces, ...rest].filter((c, i, a) => a.indexOf(c) === i);
  }

  // Play each plan (t: trump, d: thrown out, call) against the same n likely deals.
  // Adds s, how good it was; make, how often the bid was made; and pts, points taken on average.
  function tryPlans(v, list, n, rnd = Math.random) {
    const hand = v.hands[v.me], H = handSize(v.cfg), call = isCall(v), others = deckOf(v.cfg).filter(c => !hand.includes(c)), sits = v.sits === undefined ? null : v.sits;
    list.forEach(p => { p.s = p.make = p.pts = 0; });
    for (let i = 0; i < n; i++) {
      const o = shuffle(others.slice(), rnd), hands = [], holder = {};
      // A laid-down hand is dealt last, so the players still in always get full hands.
      [1, 2, 3].map(k => (v.me + k) % 4).sort((x, y) => (x === sits) - (y === sits)).forEach((s, j) => { hands[s] = s === sits ? [] : o.slice(j * H, j * H + H); });
      if (call) { hands.forEach((h, s) => h && h.forEach(c => { holder[c] = s; })); hand.forEach(c => { holder[c] = v.me; }); }
      for (const p of list) {
        const h = hands.slice(), got = [0, 0], team = call ? sides(v.me, holder[p.call]) : [0, 1, 0, 1], b = team[v.me];
        h[v.me] = hand.filter(c => !p.d.includes(c));
        if (v.cfg.kittyTo !== 'last') got[b] = sum(p.d);
        playOut(h, [], v.me, 0, got, p.t, v.cfg, v.me, team, p.call, sum(p.d), sits);
        const made = v.moon ? !got.lost : got[b] >= v.high.amount;
        const own = v.moon ? (made ? MOON : -MOON) : made ? (v.cfg.scoreBid ? v.high.amount : got[b]) : -v.high.amount;
        // Call partner is every player for themselves in the end: compare with what the other three get.
        p.s += call ? own - ((p.call && holder[p.call] === v.me ? 0 : own / 2) + got[1 - b]) / 3 + got[b] * .15 : own - got[1 - b] + got[b] * .3;
        p.make += made / n; p.pts += got[b] / n;
      }
    }
    return list;
  }

  // Experts play out several trump and throw-out choices against likely deals and keep the best.
  function planKitty(v, rnd) {
    const hand = v.hands[v.me], call = isCall(v), plans = [];
    const colors = COLORS.filter(t => !v.asked || t === v.asked).map(t => ({ t, d: chooseDiscards(hand, t, v.cfg.kittyTo !== 'last' && !v.moon, hand.length - handSize(v.cfg)) }))
      .sort((x, y) => value(hand.filter(c => !y.d.includes(c)), y.t, weights(v)) - value(hand.filter(c => !x.d.includes(c)), x.t, weights(v))).slice(0, 2);
    for (const { t, d } of colors) {
      plans.push({ t, d });
      const side3 = hand.filter(c => suit(c, t) !== t && RANKS[c] !== 15 && !d.includes(c));
      d.forEach(out => side3.forEach(add => plans.push({ t, d: [...d.filter(c => c !== out), add] })));
    }
    const trial = (list, n) => tryPlans(v, list, n, rnd).sort((x, y) => y.s - x.s);
    if (call) plans.forEach(p => { p.call = calls(hand, p.t, v.cfg)[0]; });
    let short = trial(plans, 14).slice(0, call ? 3 : 6);
    if (call) short = short.flatMap(p => calls(hand, p.t, v.cfg).slice(0, 5).map(c => ({ ...p, call: c })));
    // Going alone: call a card that stays in this hand, but only when it is all but certain to make it.
    if (call) {
      const p = short[0], kept = hand.filter(c => !p.d.includes(c)), sideTop = kept.filter(c => suit(c, p.t) !== p.t).sort((a, b) => rank(b, v.cfg) - rank(a, v.cfg));
      const trumps = kept.filter(c => suit(c, p.t) === p.t).sort((a, b) => rank(b, v.cfg) - rank(a, v.cfg));
      short.push({ ...p, call: sideTop[0] || trumps[1] || trumps[0], alone: true });
    }
    const best = trial(short, call ? 45 : 70).find(p => !p.alone || p.make > .92);
    return { type: 'trump', trump: best.t, discards: best.d, ...(call ? { call: best.call } : {}) };
  }

  /* Call partner: whoever holds the called card should show it early, because the bidder wants to
     know who is on their side. If its color is led, play it whenever it can take the hand; use it to
     save a hand the bidder might lose; and lead it when it cannot be beaten. The exceptions: the
     bidder already has the hand won, a higher card is on the table, or it is a card that would
     probably lose. Returns the called card, or null to play as usual. */
  function mustTell(hand, ok, trick, trump, cfg, seat, bidder, unseen, team, sits, called) {
    if (seat === bidder || !ok.includes(called) || !hand.includes(called)) return null;
    const S = suit(called, trump), above = unseen.filter(c => suit(c, trump) === S && rank(c, cfg) > rank(called, cfg)).length;
    const strong = above === 0 || rank(called, cfg) >= 14 && called !== 'bird';
    if (!strong) return null;
    if (!trick.length) return above === 0 ? called : null;
    const best = winning(trick, trump, cfg), led = suit(trick[0].card, trump);
    if (winning([...trick, { seat, card: called }], trump, cfg).seat !== seat) return null;
    const mine = best.seat === bidder, last = trick.length === size(sits) - 1;
    const higher = unseen.some(c => suit(c, trump) === suit(best.card, trump) && rank(c, cfg) > rank(best.card, cfg));
    const trumpOut = unseen.some(c => suit(c, trump) === trump);
    if (mine && (last || (!higher && (suit(best.card, trump) === trump || !trumpOut)))) return null;
    if (led === S) return called;
    // Its color was not led, so this would be trumping in: worth it to save points.
    return trick.reduce((t, p) => t + points(p.card), 0) >= 5 ? called : null;
  }

  /* The color to call when the bidder asks. The bidder has something of everything, so length matters
     most. With the short deck there are fewer small trump about, and high ones count for more. */
  function longColor(hand, cfg) {
    const high = { 15: 4, 14: 3, 13: 2, 12: 1 }, w = cfg.shortDeck ? TUNE.shortHigh : TUNE.fullHigh;
    return COLORS.map(t => ({ t, s: hand.filter(c => c[0] === t && c !== 'bird').reduce((n, c) => n + 10 + w * (high[RANKS[c]] || 0), 0) })).sort((a, b) => b.s - a.s)[0].t;
  }
  // Is it better to let the partner call trump? Play both ways through the same likely deals.
  // Returns how much better asking is, in points, with how often each way makes the bid.
  function askOrNot(v, mine, n = 70, rnd = Math.random) {
    const hand = v.hands[v.me], H = handSize(v.cfg), others = deckOf(v.cfg).filter(c => !hand.includes(c)), mate = (v.me + 2) % 4, team = [0, 1, 2, 3].map(s => (s - v.me) % 2 ? 1 : 0);
    const out = Object.fromEntries(COLORS.map(t => [t, chooseDiscards(hand, t, v.cfg.kittyTo !== 'last', hand.length - H)])), r = { by: 0, ask: 0, own: 0 };
    for (let i = 0; i < n; i++) {
      const o = shuffle(others.slice(), rnd), hands = [];
      [1, 2, 3].forEach((k, j) => { hands[(v.me + k) % 4] = o.slice(j * H, j * H + H); });
      const t = longColor(hands[mate], v.cfg), go = (t, d) => {
        const h = hands.slice(), got = [v.cfg.kittyTo === 'last' ? 0 : sum(d), 0];
        h[v.me] = hand.filter(c => !d.includes(c));
        playOut(h, [], v.me, 0, got, t, v.cfg, v.me, team, null, sum(d), null);
        const made = got[0] >= v.high.amount;
        return [(made ? (v.cfg.scoreBid ? v.high.amount : got[0]) : -v.high.amount) - got[1], made];
      }, a = go(t, out[t]), b = go(mine.trump, mine.discards);
      r.by += (a[0] - b[0]) / n; r.ask += a[1] / n; r.own += b[1] / n;
    }
    return r;
  }
  // Only a hand without a long color is worth asking about.
  const longest = v => Math.max(...COLORS.map(t => v.hands[v.me].filter(c => c[0] === t || c === 'bird').length));
  function shouldAsk(v, mine, level, rnd) {
    if (!canAsk(v) || level < 3 || longest(v) > (v.cfg.shortDeck ? 5 : 6)) return false;
    const r = askOrNot(v, mine, level === 5 ? 90 : 40, rnd);
    return r.by > 8;
  }

  // Rule-of-thumb play. `unseen` holds cards that may be in other hands.
  function quickPlay(hand, trick, trump, cfg, seat, bidder, unseen, team, sits, called) {
    const ok = legal(hand, trick, trump);
    if (ok.length === 1) return ok[0];
    const R = c => rank(c, cfg), S = c => suit(c, trump);
    const boss = c => !unseen.some(u => S(u) === S(c) && R(u) > R(c));
    const cheap = c => points(c) * 3 + R(c) + (S(c) === trump ? 25 : 0) + (R(c) === 15 ? 20 : 0);
    const low = list => list.reduce((a, b) => cheap(b) < cheap(a) ? b : a);
    const top = (list, f) => list.reduce((a, b) => f(b) > f(a) ? b : a);

    if (called && TUNE.tell) {
      const c = mustTell(hand, ok, trick, trump, cfg, seat, bidder, unseen, team, sits, called);
      if (c) return c;
    }
    if (!trick.length) {
      const trumps = ok.filter(c => S(c) === trump), out = unseen.some(c => S(c) === trump);
      if (allied(team, seat, bidder) && out && trumps.length) {
        const hi = trumps.filter(boss);
        if (hi.length) return top(hi, R);
        // If the partner was called for a high trump, lead low and let them cover. Otherwise,
        // without the highest trump, lead one that pushes the high ones out rather than a small one.
        if (seat === bidder && trumps.length > 3) return TUNE.lead && !(called && S(called) === trump) ? top(trumps, c => R(c) - points(c) * 1.5) : low(trumps);
      }
      const win = ok.filter(c => S(c) !== trump && boss(c));
      if (win.length) return top(win, c => points(c) + R(c) / 20);
      if (!out && trumps.length > 1) return top(trumps, R);
      const plain = ok.filter(c => S(c) !== trump);
      return low(plain.length ? plain : ok);
    }

    const best = winning(trick, trump, cfg), last = trick.length === size(sits) - 1;
    const beats = c => winning([...trick, { seat, card: c }], trump, cfg).seat === seat;
    const pot = trick.reduce((t, p) => t + points(p.card), 0);
    const mate = allied(team, best.seat, seat);
    const safe = last || (boss(best.card) && (S(best.card) === trump || !unseen.some(c => S(c) === trump)));
    if (mate && (safe || (boss(best.card) && trick.length > 1))) {
      const give = ok.filter(c => points(c) && !(R(c) === 15) && !(S(c) === trump && boss(c)));
      return give.length ? top(give, points) : low(ok);
    }
    const wins = ok.filter(beats);
    // A partner's card that can still be beaten needs help: take the hand with the highest card if you have it.
    if (mate && !last && TUNE.cover && wins.length && !boss(best.card)) {
      const sure = wins.filter(c => boss(c) && (S(c) === trump || !unseen.some(u => S(u) === trump) || S(c) === S(best.card)));
      if (sure.length) return low(sure);
    }
    if (wins.length && !mate) {
      if (last) {
        // Nobody can answer, so a lower card may do. Keep the 1 if its color still has plenty to run;
        // if it might get trumped later, take its points now.
        const lower = wins.filter(c => R(c) < 15 && S(c) !== trump), one = wins.find(c => R(c) === 15 && S(c) !== trump);
        if (TUNE.keep && one && lower.length && unseen.filter(u => S(u) === S(one)).length >= 5) return top(lower, c => points(c) - R(c) / 10);
        if (pot || wins.some(c => S(c) !== trump)) return top(wins, c => points(c) * (R(c) === 15 ? .3 : 1) - R(c) / 10 - (S(c) === trump ? 4 : 0));
      } else {
        const sure = wins.filter(boss);
        if (sure.length && (pot || S(sure[0]) !== trump)) return low(sure);
        // Play high to take the hand, or at least make them spend something better.
        if (TUNE.big) { const over = c => unseen.filter(u => S(u) === S(c) && R(u) > R(c)).length, big = wins.filter(c => R(c) === 14 && over(c) <= 1 && S(c) !== trump); if (big.length && trick.length > 1) return big[0]; }
        if (pot >= 10) return top(wins, c => R(c) - points(c));
        const plain = wins.filter(c => !points(c) && S(c) !== trump && R(c) >= 11);
        if (TUNE.high && plain.length) return top(plain, R);
      }
    }
    return low(ok);
  }

  // In an imagined deal every card is placed, so the partner is known there.
  function worldSides(v, w) {
    if (!isCall(v)) return [0, 1, 0, 1];
    return sides(v.high.seat, partner({ ...v, hands: w.hands }));
  }

  // Deal the unseen cards at random in a way that fits what this player knows.
  function imagine(v, rnd) {
    const me = v.me, bidder = v.high.seat, cfg = v.cfg, T = v.trump;
    const played = [...v.tricks.flatMap(k => k.plays), ...v.trick];
    const seen = new Set([...v.hands[me], ...(v.discards || []), ...played.map(p => p.card)]);
    const out = outOf(v);
    const pool = deckOf(cfg).filter(c => !seen.has(c));
    const need = v.counts.map((n, i) => i === me ? 0 : i === v.sits ? v.laidCount : n), away = v.sits === null || v.sits === undefined ? null : v.sits;
    // In an open kitty everyone saw five cards go to the bidder: they are in that hand or thrown out.
    const laidOpen = new Set(v.kitty || []);
    const strong = v.asked ? (bidder + 2) % 4 : bidder;
    const one = T + '1', chance = TUNE.one && pool.includes(one) && !out[bidder].has(T) && !laidOpen.has(one) ? bidderHasOne(v) : null;
    for (let tries = 0; tries < 8; tries++) {
      const solo = rnd() < .1 || tries > 5;               // now and then a bidder calls their own card
      const hands = [[], [], [], []], bin = [], room = need.slice();
      let left = shuffle(pool.slice(), rnd);
      if (me !== bidder) {                                // the bidder rarely throws out trump or a 1
        left.sort((a, b) => dump(a) - dump(b));
        // Kitty cards the bidder has no room for, or is out of, must have been thrown out.
        const open = left.filter(c => laidOpen.has(c)), gone = open.filter(c => out[bidder].has(suit(c, T))), keep = open.filter(c => !gone.includes(c));
        const forced = [...gone, ...keep.slice(0, Math.max(0, keep.length - need[bidder]))];
        const cut = [...forced, ...left.filter(c => c !== v.called && !forced.includes(c)).slice(0, 12).sort(() => rnd() - .5)].slice(0, away === null ? 5 : 6);
        bin.push(...cut); left = shuffle(left.filter(c => !cut.includes(c)), rnd);
      }
      const holds = chance === null || tries > 5 ? null : rnd() < chance;
      const may = (i, c) => !(holds !== null && c === one && (i === bidder) !== holds) && !out[i].has(suit(c, T)) && !(c === v.called && i === bidder && !solo) && !(i !== bidder && laidOpen.has(c));
      const can = c => [0, 1, 2, 3].filter(i => need[i] && may(i, c));
      left.sort((a, b) => can(a).length - can(b).length);
      let good = true;
      for (const c of left) {
        let opts = [0, 1, 2, 3].filter(i => room[i] && may(i, c));
        if (!opts.length) {
          if (tries < 7) { good = false; break; }
          opts = [0, 1, 2, 3].filter(i => room[i]);
        }
        // Whoever named trump has more of it than an even share.
        const pull = i => room[i] * (i === strong && suit(c, T) === T ? TUNE.heavy : 1);
        let r = rnd() * opts.reduce((t, i) => t + pull(i), 0), s = opts[0];
        for (const i of opts) { r -= pull(i); if (r <= 0) { s = i; break; } }
        hands[s].push(c); room[s]--;
      }
      if (good) { if (away !== null) hands[away] = []; hands[me] = v.hands[me].slice(); const w = { hands, bin: v.discards || bin }; w.team = worldSides(v, w); return w; }
    }
    function dump(c) { return (suit(c, T) === T ? 50 : 0) + (rank(c, cfg) === 15 ? 40 : 0) + rnd() * 20; }
  }

  // Play a round out from here with rule-of-thumb play; returns points per side.
  function playOut(hands, trick, turn, tricksDone, got, trump, cfg, bidder, team, called, thrown, sits) {
    // Until the called card is played, each player acts only on what they know about the sides.
    let minds = called && hands.some(h => h.includes(called)) ? [0, 1, 2, 3].map(s => seesSides(s, bidder, mateOf(team, bidder))) : null;
    const H = handSize(cfg);
    while (tricksDone < H) {
      const unseen = [];
      for (let i = 0; i < 4; i++) if (i !== turn) unseen.push(...hands[i]);
      const c = quickPlay(hands[turn], trick, trump, cfg, turn, bidder, unseen, minds ? minds[turn] : team, sits, minds ? called : null);
      if (c === called) minds = null;
      hands[turn] = hands[turn].filter(x => x !== c);
      trick = [...trick, { seat: turn, card: c }];
      if (trick.length === size(sits)) {
        turn = winning(trick, trump, cfg).seat;
        tricksDone++;
        if (team[turn] !== team[bidder]) got.lost = true;  // enough to stop someone shooting the moon
        got[team[turn]] += sum(trick.map(p => p.card)) + (tricksDone === H ? lastPoints(cfg, thrown) : 0);
        trick = [];
      } else turn = after(turn, sits);
    }
    return got;
  }

  // How well an imagined deal explains what everyone has bid and played so far (0 to 1).
  function fits(v, w) {
    const T = v.trump, cfg = v.cfg, bidder = v.high.seat, me = v.me;
    const plays = [...v.tricks.map(k => k.plays), v.trick];
    const start = w.hands.map(h => h.slice());
    plays.forEach(t => t.forEach(p => start[p.seat].push(p.card)));
    let p = 1;
    // Do the places their cards came from make sense for this hand?
    for (let s = 0; s < 4; s++) if (s !== me) {
      const mind = (v.reads && v.reads[s]) || OPEN_MIND, seen = playsBy(v, s);
      if (seen.length) p *= explain(start[s], seen, T, cfg).reduce((t, x, i) => t + x * mind[i], 0) * Math.pow(8, seen.length);
    }
    // Someone who named trump has plenty of it.
    // If their partner called it, it is the partner who has plenty.
    if (v.asked) { const s = (bidder + 2) % 4; if (s !== me) p *= Math.exp(-.7 * Math.max(0, handSize(cfg) * .45 - start[s].filter(c => suit(c, T) === T).length)); }
    else if (bidder !== me) p *= Math.exp(-.8 * Math.max(0, handSize(cfg) * .6 - start[bidder].filter(c => suit(c, T) === T).length));
    // A pass or a high bid says how good the first ten cards were.
    for (let s = 0; s < 4; s++) if (s !== me && s !== bidder && s !== v.sits) {
      const mine = v.bids.filter(b => b.seat === s), top = Math.max(0, ...mine.map(b => b.amount || 0));
      const est = strength(start[s], weights(v)) + SHIFT(v.cfg), i = v.bids.findIndex(b => b.seat === s && b.amount === null && !b.check);
      const faced = Math.max(0, ...v.bids.slice(0, i < 0 ? 0 : i).map(b => b.amount || 0));
      if (top) p *= Math.exp(-Math.max(0, top - 5 - est) / 12);
      if (faced) p *= Math.exp(-Math.max(0, est - faced - 15) / 15);
    }
    // Would each player really have played that card from that hand?
    const now = start, mate = isCall(v) ? mateOf(w.team, bidder) : 0;
    let secret = isCall(v);
    for (const t of plays) for (let i = 0; i < t.length; i++) {
      const { seat, card } = t[i];
      if (seat !== me) {
        const rest = w.bin.slice();
        for (let j = 0; j < 4; j++) if (j !== seat) rest.push(...now[j]);
        const c = quickPlay(now[seat], t.slice(0, i), T, cfg, seat, bidder, rest, secret ? seesSides(seat, bidder, mate) : w.team, v.sits, secret ? v.called : null);
        if (c !== card) p *= suit(c, T) === suit(card, T) && points(c) === points(card) ? .85 : .4;
      }
      now[seat] = now[seat].filter(c => c !== card);
      if (card === v.called) secret = false;
    }
    return p;
  }

  // Likely deals. Experts imagine more than they need and keep the ones that explain the play.
  function deals(v, n, read, rnd) {
    if (!read) return Array.from({ length: n }, () => imagine(v, rnd));
    const all = Array.from({ length: n * 3 }, () => { const w = imagine(v, rnd); return [w, fits(v, w)]; });
    const total = all.reduce((t, a) => t + a[1], 0), out = [];
    let at = rnd() * total / n, run = 0;
    for (const [w, p] of all) { run += p; while (at < run && out.length < n) { out.push(w); at += total / n; } }
    return out.length ? out : all.slice(0, n).map(a => a[0]);
  }

  /* Chance that the other side takes the hand if this card goes on it. Everyone still to play tries to
     take it for their side, so a partner behind who can still beat the other side counts too. */
  function exposed(v, c, worlds) {
    const T = v.trump, trick = [...v.trick, { seat: v.me, card: c }], behind = [];
    for (let s = after(v.me, v.sits), n = trick.length; n < size(v.sits); n++, s = after(s, v.sits)) behind.push(s);
    let bad = 0;
    for (const w of worlds) {
      const lost = (t, i) => {
        if (i === behind.length) return w.team[winning(t, T, v.cfg).seat] !== w.team[v.me];
        const s = behind[i], go = x => lost([...t, { seat: s, card: x }], i + 1), opts = legal(w.hands[s], t, T);
        return w.team[s] !== w.team[v.me] ? opts.some(go) : opts.every(go);
      };
      if (lost(trick, 0)) bad++;
    }
    return bad / worlds.length;
  }

  function botPlay(v, level, rnd = Math.random, samples) {
    const hand = v.hands[v.me], T = v.trump, ok = legal(hand, v.trick, T);
    if (ok.length === 1) return { type: 'play', card: ok[0] };
    if (rnd() < SLIP[level]) return { type: 'play', card: ok[Math.floor(rnd() * ok.length)] };
    const used = new Set([...hand, ...(v.discards || []), ...(level > 2 ? v.tricks.flatMap(k => k.plays.map(p => p.card)) : []), ...v.trick.map(p => p.card)]);
    const bidder = v.high.seat;
    const usual = quickPlay(hand, v.trick, T, v.cfg, v.me, bidder, deckOf(v.cfg).filter(c => !used.has(c)), teams(v), v.sits, shown(v) ? null : v.called);
    if (level < 4) return { type: 'play', card: usual };

    return { type: 'play', card: ponder(v, level, usual, rnd, samples).card };
  }

  /* Think ahead: play every sensible card out through likely deals. With every = true the
     cards ruled out early are played out too, so the coach can talk about any of them. */
  function ponder(v, level, usual, rnd = Math.random, samples, every) {
    const hand = v.hands[v.me], T = v.trump, ok = legal(hand, v.trick, T), bidder = v.high.seat;
    const n = samples || (level === 5 ? 110 : 50), worlds = deals(v, n, level === 5, rnd), risk = {};
    if (every) ok.forEach(c => { risk[c] = exposed(v, c, worlds); });
    // Don't take the lead with a 14 when an opponent behind may well beat it and a blank card would do.
    // (Dropping a 5 to save a 13 is fine; dropping a 10 is not.)
    const blank = c => ok.some(x => !points(x) && (suit(x, T) !== T || suit(c, T) === T) && (points(c) > 5 || rank(x, v.cfg) < 13));
    const takes = c => rank(c, v.cfg) >= 14 && c !== 'bird' && v.trick.length && winning([...v.trick, { seat: v.me, card: c }], T, v.cfg).seat === v.me;
    // Points put on someone else's hand are left to the trial deals: they show when a partner still to play
    // is likely to take it. Ruling these out by a fixed risk cost Sharp and Expert about 5 points a round in tests.
    let list = ok.filter(c => !points(c) || !blank(c) || !takes(c) || (every ? risk[c] : exposed(v, c, worlds)) < TUNE.risk);
    if (!list.length) list = ok;
    // Don't waste a called card under a higher one of its color, such as a 14 on a 1.
    if (v.called && !shown(v) && hand.includes(v.called) && v.trick.some(p => suit(p.card, T) === suit(v.called, T) && rank(p.card, v.cfg) > rank(v.called, v.cfg))) {
      const others = list.filter(c => c !== v.called), spare = ok.filter(c => c !== v.called);
      if (spare.length) list = others.length ? others : spare;
    }
    // The called card is shown early, whatever the trial deals say: the bidder needs to know.
    if (TUNE.tell && usual === v.called && !shown(v)) list = [usual];
    // Set partners: get the trump out before leading other colors. With a called partner it did not pay in tests.
    if (TUNE.pull && !isCall(v) && !v.trick.length && allied(teams(v), v.me, bidder)) list = pullTrump(v, list, ok, worlds);
    if (v.moon) list = ok;                                // only taking or losing a hand matters now, not points
    if (list.length === 1 && !every) return { card: list[0] };
    const run = every ? ok : list, won = v.tricks.map(k => sum(k.plays.map(p => p.card))), stats = {};
    run.forEach(c => { stats[c] = { all: [], pts: 0, make: 0, risk: risk[c] }; });
    for (const w of worlds) for (const c of run) {
      const team = w.team, b = team[bidder], mine = team[v.me], hands = w.hands.slice(), got = [0, 0], thrown = sum(w.bin);
      v.tricks.forEach((k, j) => { got[team[k.winner]] += won[j]; });
      if (v.cfg.kittyTo !== 'last') got[b] += thrown;
      hands[v.me] = hands[v.me].filter(x => x !== c);
      let trick = [...v.trick, { seat: v.me, card: c }], turn = after(v.me, v.sits), done = v.tricks.length;
      if (v.tricks.some(k => team[k.winner] !== b)) got.lost = true;
      if (trick.length === size(v.sits)) {
        turn = winning(trick, T, v.cfg).seat; done++;
        if (team[turn] !== b) got.lost = true;
        got[team[turn]] += sum(trick.map(p => p.card)) + (done === handSize(v.cfg) ? lastPoints(v.cfg, thrown) : 0);
        trick = [];
      }
      playOut(hands, trick, turn, done, got, T, v.cfg, bidder, team, v.called, thrown, v.sits);
      const made = v.moon ? !got.lost : got[b] >= v.high.amount, net = (v.moon ? (made ? MOON : -MOON) : made ? (v.cfg.scoreBid ? v.high.amount : got[b]) : -v.high.amount) - got[1 - b], q = stats[c];
      q.all.push((b === mine ? net : -net) + (got[mine] - got[1 - mine]) * .3);
      q.pts += got[mine] / worlds.length; q.make += made / worlds.length;
    }
    const mean = a => a.reduce((t, x) => t + x, 0) / a.length;
    const gap = (x, y) => { const d = stats[x].all.map((q, k) => q - stats[y].all[k]), m = mean(d); return { by: m, err: Math.sqrt(mean(d.map(q => (q - m) ** 2)) / d.length) }; };
    run.forEach(c => { stats[c].value = mean(stats[c].all); });
    // Leave the sound habit only for a card that is clearly better, not one that got lucky.
    const from = list.includes(usual) ? usual : list.reduce((x, c) => stats[c].value > stats[x].value ? c : x);
    // Passing up a hand that the highest card would take needs a much better reason than luck of the draw.
    const wouldTake = v.trick.length && !v.moon && from === usual && winning([...v.trick, { seat: v.me, card: from }], T, v.cfg).seat === v.me;
    let card = from, best = 0;
    const topLead = !v.trick.length && !v.moon && from === usual && !deckOf(v.cfg).some(u => u !== from && suit(u, T) === suit(from, T) && rank(u, v.cfg) > rank(from, v.cfg) && !hand.includes(u) && !v.tricks.some(k => k.plays.some(p => p.card === u)));
    // A lower card that is just as sure to take the hand is always a fair choice.
    const alsoTakes = c => v.trick.length && winning([...v.trick, { seat: v.me, card: c }], T, v.cfg).seat === v.me && exposed(v, c, worlds) < .08;
    for (const c of list) if (c !== from) {
      // Going higher on a hand that is still open is not passing it up.
      const higher = TUNE.up && c !== 'bird' && wouldTake && suit(c, T) === suit(from, T) && rank(c, v.cfg) > rank(from, v.cfg);
      const need = higher && TUNE.up > 1 ? .3 : wouldTake && !higher && !alsoTakes(c) ? TUNE.firm : topLead ? TUNE.flead : TUNE.sure;
       const d = gap(c, from); if (d.by > need * d.err && d.by > best) { best = d.by; card = c; } }
    return { card, ok, stats, gap, deals: worlds.length };
  }

  // pull 1: lead trump that cannot be beaten while the other side may have some. 2: also lead lower ones with trump to spare.
  function pullTrump(v, list, ok, worlds) {
    const T = v.trump, mine = ok.filter(c => suit(c, T) === T);
    if (!mine.length) return list;
    const theirs = w => [0, 1, 2, 3].filter(s => w.team[s] !== w.team[v.me]).flatMap(s => w.hands[s]).filter(c => suit(c, T) === T);
    const held = worlds.map(theirs), chance = held.filter(h => h.length).length / worlds.length;
    if (chance < .25) return list;
    const top = mine.filter(c => held.filter(h => h.some(x => rank(x, v.cfg) > rank(c, v.cfg))).length / worlds.length < .1);
    if (top.length) return top;
    return TUNE.pull > 1 && mine.length >= 3 ? mine : list;
  }

  // What an Expert would play, with the reasoning kept for the coach.
  function think(v, rnd) {
    const hand = v.hands[v.me], used = new Set([...hand, ...(v.discards || []), ...v.tricks.flatMap(k => k.plays.map(p => p.card)), ...v.trick.map(p => p.card)]);
    const usual = quickPlay(hand, v.trick, v.trump, v.cfg, v.me, v.high.seat, deckOf(v.cfg).filter(c => !used.has(c)), teams(v), v.sits, shown(v) ? null : v.called);
    return ponder(v, 5, usual, rnd, 90, true);
  }

  /* ---------- shooting the moon ---------- */

  // The best card to give: a 1 if there is one (trump first), then the highest trump, then the highest card.
  function bestGive(hand, shown, cfg) {
    const t = shown === 'bird' ? null : shown[0], worth = c => {
      const tr = t && suit(c, t) === t, one = RANKS[c] === 15 && c !== 'bird';
      return (one ? 200 : 0) + (tr ? 100 : 0) + (c === 'bird' && !t ? 13.5 : rank(c, cfg));
    };
    return hand.reduce((a, b) => worth(b) > worth(a) ? b : a);
  }
  // Show a small card of the color that will be trump.
  function bestShow(hand, w) {
    const t = bestColor(hand, w)[1], own = hand.filter(c => c[0] === t && c !== 'bird');
    return own.sort((a, b) => RANKS[a] - RANKS[b])[0] || hand[0];
  }
  // How often this hand would take every hand, over n likely deals.
  function moonChance(v, n = 60, rnd = Math.random) {
    const hand = v.hands[v.me], H = handSize(v.cfg), call = isCall(v), others = deckOf(v.cfg).filter(c => !hand.includes(c)), seen = hand.length > H;
    const shown = bestShow(hand, weights(v)), mate = (v.me + 2) % 4;
    let won = 0;
    for (let i = 0; i < n; i++) {
      const o = shuffle(others.slice(), rnd), hands = [];
      [1, 2, 3].forEach((k, j) => { hands[(v.me + k) % 4] = o.slice(j * H, j * H + H); });
      let mine = seen ? hand.slice() : [...hand, ...o.slice(3 * H)], sits = null, team = [0, 1, 0, 1], called = null;
      team = team.map(x => x === v.me % 2 ? 0 : 1);
      if (!call) { mine.push(bestGive(hands[mate], shown, v.cfg)); hands[mate] = []; sits = mate; }
      const t = COLORS.map(c => { const d = chooseDiscards(mine, c, false, mine.length - H); return { c, d, s: value(mine.filter(x => !d.includes(x)), c, weights(v)) }; }).sort((a, b) => b.s - a.s)[0];
      if (call) { called = calls(mine, t.c, v.cfg)[0]; team = sides(v.me, hands.findIndex(h => h && h.includes(called))); }
      hands[v.me] = mine.filter(x => !t.d.includes(x));
      if (!playOut(hands, [], v.me, 0, [0, 0], t.c, v.cfg, v.me, team, called, 0, sits).lost) won++;
    }
    return won / n;
  }
  // Only a very strong hand is worth checking, and the others will play harder than the trial deals do.
  const worthMoon = (v, rnd, style = 3) => canMoon(v) && strength(v.hands[v.me], weights(v)) > (v.cfg.shortDeck ? 172 : isCall(v) ? 178 : 168) && moonChance(v, 20, rnd) >= .6 && moonChance(v, 80, rnd) >= .8 - BOLD[style] / 100;

  // Points a hand like this usually takes for the bidding side, and its best color.
  function estimate(v) {
    const [est, color] = bestColor(v.hands[v.me], weights(v));
    return { points: est + SHIFT(v.cfg), color, spread: isCall(v) ? 25 : 30 };
  }

  function bot(v, level = 5, rnd = Math.random, style = 3) {
    if (v.phase === 'redeal') return { type: 'redeal', yes: level === 1 || strength(v.hands[v.me], weights(v)) + SHIFT(v.cfg) < usualBid(v) - 5 };
    if (v.phase === 'ask') return { type: 'color', trump: longColor(v.hands[v.me], v.cfg) };
    if (v.phase === 'kitty' && canAsk(v) && !(level > 3 && canMoon(v) && worthMoon(v, rnd, style))) {
      const mine = botKitty(v, level, rnd);
      return shouldAsk(v, mine, level, rnd) ? { type: 'ask' } : mine;
    }
    if (v.phase === 'show') return { type: 'show', card: bestShow(v.hands[v.me], weights(v)) };
    if (v.phase === 'give') return { type: 'give', card: bestGive(v.hands[v.me], v.shown, v.cfg) };
    if (level > 3 && canMoon(v) && worthMoon(v, rnd, style)) return { type: 'moon' };
    return v.phase === 'bid' ? botBid(v, level, rnd, style) : v.phase === 'kitty' ? botKitty(v, level, rnd) : level > 2 && canClaim(v) ? { type: 'claim' } : botPlay(v, level, rnd);
  }

  /* ---------- the chance of making a bid ---------- */

  /* Both of these play the round out many times over, with every player a bot that knows only its own cards.
     They return a function that plays one more card each time it is called; read .made and .runs as it goes. */
  function trials(deal, rnd, samples) {
    let x = null;
    const step = () => {
      if (!x) x = deal();
      const v = view(x, x.turn);
      x = act(x, x.turn, x.phase === 'play' ? botPlay(v, 4, rnd, samples) : bot(v, 3, rnd));
      if (x.turn === null) { step.runs++; if (x.result.made) step.made++; x = null; }
    };
    step.runs = step.made = 0;
    return step;
  }

  // The chance from here with every hand face up, for people watching.
  const liveOdds = (g, rnd = Math.random, samples = 6) => { const now = JSON.stringify({ ...g, history: [], reads: null }); return trials(() => JSON.parse(now), rnd, samples); };

  /* The chance with these cards if everyone else's were dealt at random. Nothing is assumed about
     the others, not even from their bids.
     before: h.hand is what they bid on, so the kitty is random too and trump is still to be picked.
     Otherwise it is the hand they played, with what they threw out and named. */
  function handOdds(h, rnd = Math.random, samples = 6) {
    const { cfg, moon } = h, H = handSize(cfg), set = !isCall({ cfg }), base = {
      cfg: { ...cfg, moon: 'off' }, scores: set ? [0, 0] : [0, 0, 0, 0], history: [], round: 1, dealer: 3, reads: null, sly: null, turn: 0, bids: [{ seat: 0, amount: h.amount }], passed: [false, true, true, true], checked: [false, false, false, false],
      high: { seat: 0, amount: h.amount, moon: !!moon }, trump: null, called: null, asked: null, moon: !!moon, sits: null, shown: null, given: null, laid: [], discards: [], trick: [], tricks: [], result: null
    };
    return trials(() => {
      const o = shuffle(deckOf(cfg).filter(c => !h.hand.includes(c) && !(h.discards || []).includes(c)), rnd), hands = [h.hand.slice(), o.slice(0, H), o.slice(H, 2 * H), o.slice(2 * H, 3 * H)], kitty = o.slice(3 * H);
      if (!h.before) {
        const away = moon && set;                         // the partner gave a card, and laid down the other nine
        return { ...base, phase: 'play', kitty: [], hands: away ? [hands[0], hands[1], [], o.slice(H, 2 * H)] : hands, laid: away ? o.slice(2 * H) : [], sits: away ? 2 : null, discards: h.discards.slice(), trump: h.trump, called: h.called || null };
      }
      if (moon && set) return { ...base, phase: 'show', kitty, hands };
      hands[0].push(...kitty);
      return { ...base, phase: 'kitty', kitty, hands };
    }, rnd, samples);
  }
  // What is already certain: true, false, or null if it is still open.
  function settled(g) {
    if (!g.high || g.phase !== 'play') return null;
    const T = teams(g), b = T[g.high.seat];
    if (g.moon) return g.tricks.some(k => T[k.winner] !== b) ? false : null;
    if (T.includes(null)) return null;
    const got = taken(g), all = 180 + g.cfg.lastHand;
    return got[b] >= g.high.amount ? true : all - got[1 - b] < g.high.amount ? false : null;
  }

  const api = { handOdds, liveOdds, settled, STYLES, canAsk, longColor, askOrNot, longest, share, MOON, canMoon, toThrow, moonChance, bestGive, bestShow, canCheck, bidFor, TUNE, think, tryPlans, estimate, outOf, usualBid, weights, deckOf, handSize, SHORT_DECK, maxBid, lastPoints, poor, WC, calls, teams, partner, shown, half, isCall, deals, NO_ORDER, OPEN_MIND, LEVELS, canClaim, habit, tidy, exposed, imagine, COLORS, DECK, DEFAULTS, W, points, suit, rank, sum, next, legal, winning, newGame, act, minBid, taken, view, bot, features, value, bestColor, botKitty, shuffle };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Roost = api;
})(typeof self !== 'undefined' ? self : this);
