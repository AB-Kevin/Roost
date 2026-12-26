/* The coach for training mode. It turns the Expert's thinking into plain sentences.
   It is given a view(), so it knows only what the player could know.
   Everything it returns is plain text: { move, title, lines }. */
(function (root) {
  const E = typeof module !== 'undefined' && module.exports ? require('./engine.js') : root.Roost;
  let NAME = { k: 'black', r: 'red', y: 'yellow', g: 'green' };
  const cn = c => c === 'bird' ? 'the Bird' : `the ${NAME[c[0]]} ${c.slice(1)}`;
  const cap = s => s[0].toUpperCase() + s.slice(1);
  const join = (a, w = 'and') => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} ${w} ${a[a.length - 1]}`;
  const few = (cards, w = 'or') => cards.length > 3 ? `${cards.length} higher cards` : join(cards.map(cn), w);
  const five = n => Math.round(n / 5) * 5;
  const tenths = p => p > .97 ? 'nearly every one' : p < .03 ? 'almost none' : `about ${Math.min(9, Math.max(1, Math.round(p * 10)))} in 10`;

  // name(seat) gives a player's name. colors, if given, holds the names of the four colors.
  function make(name, colors) {
    if (colors) NAME = colors;
    const who = (v, s) => s === v.me ? 'you' : name(s);

    /* ---------- cards on the table ---------- */

    function facts(v) {
      const T = v.trump, S = c => E.suit(c, T), R = c => E.rank(c, v.cfg), out = E.outOf(v), me = v.me;
      const seen = new Set([...v.hands[me], ...(v.discards || []), ...v.tricks.flatMap(k => k.plays.map(p => p.card)), ...v.trick.map(p => p.card)]);
      const others = [0, 1, 2, 3].filter(s => s !== me);
      const unseen = E.deckOf(v.cfg).filter(c => !seen.has(c) && others.some(s => !out[s].has(S(c))));
      const team = E.teams(v), ours = s => team[s] !== null && team[s] === team[me];
      return { T, S, R, out, others, unseen, team, ours, hand: v.hands[me], trumpOut: unseen.filter(c => S(c) === T),
        higher: c => unseen.filter(u => S(u) === S(c) && R(u) > R(c)).sort((a, b) => R(b) - R(a)) };
    }

    // Why this card does what it does. Each entry is one sentence.
    function why(v, c, t) {
      const f = facts(v), { S, R, T, ours, hand } = f, trick = v.trick, ok = E.legal(hand, trick, T), pts = E.points(c), up = f.higher(c), isT = S(c) === T;
      const col = NAME[S(c)], w = [], out = f.trumpOut.length, risk = t && t.stats && t.stats[c] ? t.stats[c].risk : 0;
      if (hand.length === 1) return ['It’s your last card.'];
      if (ok.length === 1) return [`You have to follow ${NAME[S(trick[0].card)]}, and this is the only one you have.`];

      const calling = v.called && !E.shown(v);
      if (calling && c === v.called && v.me !== v.high.seat) {
        w.push(`${name(v.high.seat)} called this card, so playing it shows them you’re their partner. The bidder wants to know that as early as possible.`);
        if (trick.length) w.push(up.length ? `It takes the lead, though ${few(up)} could still beat it.` : S(c) === T || !out ? 'It also takes the hand, so nobody else can grab the points.' : 'It also takes the hand unless someone trumps it.');
        else w.push('Nothing in its color can beat it.');
        return w;
      }
      if (calling && !trick.length && v.me === v.high.seat && isT && S(v.called) === T && !hand.includes(v.called) && R(c) < R(v.called)) return [`You called ${cn(v.called)}, so whoever has it should cover this for you. That keeps the points on your side and shows you who your partner is.`];
      if (!trick.length) {
        if (isT) {
          if (!out) w.push('Nobody else has trump, so this is sure to win.');
          else {
            if (ours(v.high.seat)) w.push(`Leading trump makes everyone else use theirs up. ${out === 1 ? 'One is' : `Up to ${out} are`} still out, and once they’re gone your other high cards are safe.`);
            else w.push('This pulls trump out of the bidder’s hand, but it uses up yours too.');
            w.push(up.length ? `${cap(few(up))} could still beat it${pts ? `, and it’s worth ${pts}` : ''}.` : 'Nothing left can beat it.');
          }
        } else if (!up.length) {
          w.push(out ? `It’s the highest ${col} left, so only trump can beat it.` : `It’s the highest ${col} left and nobody has trump, so it’s sure to win.`);
          const danger = f.others.filter(s => !ours(s) && f.out[s].has(S(c)) && !f.out[s].has(T));
          if (out && danger.length) w.push(`Be careful, though: ${join(danger.map(name))} ${danger.length > 1 ? 'are' : 'is'} out of ${col} and might trump it.`);
          else if (pts) w.push(`It brings its own ${pts} points along with whatever the others have to play.`);
        } else if (pts) w.push(`It’s worth ${pts}, and ${few(up)} could still beat it, so you’d be putting those points at risk.`);
        else if (R(c) >= 11) w.push(`${cap(few(up, 'and'))} ${up.length > 1 ? 'are' : 'is'} still out, so it may not win, but it isn’t worth any points if it loses.`);
        else w.push('It’s worth nothing, so you lose little if someone takes it, and your strong cards stay in your hand.');
        return w;
      }

      const best = E.winning(trick, T, v.cfg), led = S(trick[0].card), last = trick.length === 3, pot = trick.reduce((s, p) => s + E.points(p.card), 0);
      const takes = E.winning([...trick, { seat: v.me, card: c }], T, v.cfg).seat === v.me, mate = ours(best.seat), unsure = f.team[best.seat] === null;
      const them = name(best.seat);
      if (takes) {
        if (isT && led !== T) w.push(`You’re out of ${NAME[led]}, so you’re allowed to trump.`);
        if (last) w.push(mate ? `It takes the hand, but ${them} already had it won for your side, so you’d be using up a good card.` : `You play last, so this takes the hand for certain${pot + pts ? `, and it’s worth ${pot + pts} points` : ''}.`);
        else if (!up.length && (isT || !out)) w.push('Nothing left can beat it, so the hand is yours.');
        else if (!up.length) w.push(`It’s the highest ${col} left, so only trump could take the hand from you.`);
        else w.push(`It takes the lead for now, but ${few(up)} could still beat it${pts ? `, and you’d lose its ${pts} points` : ''}.`);
        if (!last && mate) {
          const blocked = f.unseen.filter(u => S(u) === S(best.card) && R(u) > R(best.card) && (isT && S(best.card) !== T || R(u) < R(c)));
          const all = ok.every(x => E.winning([...trick, { seat: v.me, card: x }], T, v.cfg).seat === v.me);
          w.push(all ? `${them} was already ahead for your side, but any card you can play goes over theirs.` : blocked.length ? `${them} was ahead for your side, and going higher means ${few(blocked)} can’t take it.` : `${them} was already ahead for your side, so think twice before spending a good card here.`);
        }
        return w;
      }
      const winners = ok.filter(x => E.winning([...trick, { seat: v.me, card: x }], T, v.cfg).seat === v.me), spare = ok.filter(x => E.points(x) && !winners.includes(x));
      if (mate) {
        if (pts) w.push(risk < .2 ? `${them} is on your side and should win this hand, so these ${pts} points go to your team.` : `${them} is ahead for your side but could still be beaten, and then you’d lose these ${pts} points.`);
        else if (risk >= .2 && spare.length) w.push(`${them} is ahead for your side but isn’t safe yet, so hold your points back.`);
        else w.push(spare.length ? `${them} should win this hand for your side, so you could add points here, but this keeps them for later.` : `${them} has this one for your side, and you have no spare points to add, so play something you won’t miss.`);
      } else {
        if (unsure) w.push(`${them} is winning, and you can’t tell yet whether they’re on your side.`);
        if (pts) w.push(unsure ? `Putting ${pts} points on it is a gamble.` : `${them} is winning, so this gives away ${pts} points.`);
        else if (!winners.length) w.push(`You can’t beat ${cn(best.card)}, so play something worth nothing and keep your better cards.`);
        else w.push(`You could take this hand, but ${pot ? `it only has ${pot} points in it so far` : 'there are no points in it so far'}. Letting it go saves ${join(winners.slice(0, 2).map(cn))}.`);
      }
      if (S(c) !== led && !isT && hand.filter(x => S(x) === S(c)).length === 1 && hand.some(x => S(x) === T)) w.push(`It’s also your last ${col}, so next time ${col} is led you can trump it.`);
      return w;
    }

    // How two cards compared when both were played out through the same likely deals.
    function numbers(v, t, a, b) {
      const x = t.stats[a], y = t.stats[b], bidding = facts(v).ours(v.high.seat), dm = (x.make - y.make) * (bidding ? 1 : -1), dp = Math.round(x.pts - y.pts);
      const odds = q => tenths(bidding ? q.make : 1 - q.make), verb = v.moon ? (bidding ? 'makes the moon' : 'stops the moon') : bidding ? 'makes the bid' : 'stops the bid';
      if (dm >= .08) return `I played it out through ${t.deals} likely deals. ${cap(cn(a))} ${verb} in ${odds(x)}, and ${cn(b)} in ${odds(y)}.`;
      if (dp >= 3 && t.gap(a, b).by > 0) return `I played it out through ${t.deals} likely deals, and ${cn(a)} brings your side about ${dp} points more than ${cn(b)}.`;
      return null;
    }

    // When two cards do the same job right now, what sets them apart is what you keep.
    function apart(v, best, c) {
      const f = facts(v), { S, T, hand } = f, up = f.higher(c), n = x => hand.filter(y => S(y) === S(x)).length;
      if (S(best) !== T && S(c) === T) return `${cap(cn(c))} is trump, and you’ll want it later.`;
      if (!up.length) return `Keep ${cn(c)}: it’s the highest ${NAME[S(c)]} left, so it can win a hand later.`;
      if (up.length === 1) return `Keep ${cn(c)}: only ${cn(up[0])} is still above it, so it may win a hand later.`;
      if (E.points(c) > E.points(best)) return `${cap(cn(best))} risks fewer points.`;
      if (E.points(c) < E.points(best)) return `Getting rid of ${cn(best)} now saves you from losing its ${E.points(best)} points later.`;
      if (n(best) === 1 && S(best) !== T && n(c) > 1 && hand.some(x => S(x) === T)) return `${cap(cn(best))} is your only ${NAME[S(best)]}, so playing it lets you trump ${NAME[S(best)]} later.`;
      if (S(best) === S(c) && f.R(c) > f.R(best)) return `It’s better to keep the higher ${NAME[S(c)]}.`;
      return `It’s about what you have left: ${cn(c)} should do more for you later in the round.`;
    }

    function advisePlay(v) {
      const t = E.think(v), rest = t.ok.filter(c => c !== t.card).sort((a, b) => t.stats[b].value - t.stats[a].value);
      const lines = why(v, t.card, t);
      // When the best card looks like a sacrifice, say what it saves.
      if (rest.length && /gives away|gamble|at risk|spending a good card|keeps them for later/.test(lines.join(' '))) lines.push(`${/keeps them/.test(lines.join(' ')) ? '' : 'It’s still the best choice. '}${apart(v, t.card, rest[0])}`);
      const n = rest.length && numbers(v, t, t.card, rest[0]);
      if (n) lines.push(n); else if (rest.length > 1) lines.push('A few of your other cards would do about as well here.');
      return { move: { type: 'play', card: t.card }, title: `Play ${cn(t.card)}`, lines, t };
    }

    function reviewPlay(v, c, adv) {
      const t = adv.t || E.think(v), best = t.card;
      if (c === best) return { good: 2, title: 'Yes, that’s what I’d play', lines: why(v, c, t) };
      if (best === v.called && !E.shown(v)) return { good: 0, title: 'Play the card you were called for', lines: [`I’d play ${cn(best)}. ${why(v, best, t).join(' ')}`, 'It’s better to show it too early than too late.'] };
      const g = t.gap(best, c), mine = why(v, c, t), n = numbers(v, t, best, c);
      if (g.by <= Math.max(5, g.err)) return { good: 2, title: 'That works too', lines: [...mine, `I was leaning toward ${cn(best)}, but it comes out about the same.`] };
      const fresh = why(v, best, t).filter(x => !mine.includes(x));
      const lines = [`${cap(cn(c))}: ${lower(mine)}`, fresh.length ? `I’d play ${cn(best)} instead: ${lower(fresh)}` : `I’d play ${cn(best)} instead. ${apart(v, best, c)}`];
      if (n) lines.push(n);
      return g.by < 25 ? { good: 1, title: 'It could work, but there’s something better', lines } : { good: 0, title: 'I’d think again', lines };
    }
    const lower = a => { const s = a.join(' '); return /^(You|It|This|Nothing|Nobody|Leading|There|Putting)/.test(s) ? s[0].toLowerCase() + s.slice(1) : s; };

    /* ---------- bidding ---------- */

    function handWords(v) {
      const e = E.estimate(v), h = v.hands[v.me], t = e.color, tr = h.filter(c => E.suit(c, t) === t), top = [1, 14, 13].filter(n => h.includes(t + n));
      const aces = E.COLORS.filter(c => c !== t && h.includes(c + 1)).map(c => cn(c + 1)), about = five(e.points);
      return { ...e, about, text: [
        `Your best color is ${NAME[t]}: ${tr.length} cards${h.includes('bird') ? ' counting the Bird' : ''}${top.length ? `, with the ${join(top)}` : ', but none of its top cards'}.${aces.length ? ` You also have ${join(aces)}, which can win hands on ${aces.length > 1 ? 'their' : 'its'} own.` : ''}`,
        `With the kitty and ${E.isCall(v) ? 'a partner you call' : 'your partner’s help'}, a hand like this usually takes about ${about} of the ${E.maxBid(v)} points.`] };
    }
    const chance = (h, bid) => { const z = (h.points - bid) / h.spread; return 1 / (1 + Math.exp(-1.7 * z)); };
    const partnerHasIt = v => !E.isCall(v) && v.high && v.high.seat === (v.me + 2) % 4;

    const taking = v => v.cfg.check === 'take';
    const checkWords = v => taking(v) ? `A check takes the bid from your partner at the same ${v.high.amount}, so your side doesn’t have to make any more points.` : 'A check costs nothing: your partner keeps the bid, and you can still bid later if someone raises.';
    function adviseBid(v) {
      const h = handWords(v), lo = E.minBid(v), usual = E.usualBid(v), alone = v.passed.filter(Boolean).length === 3, m = E.bidFor(v, h.points + 9, 5), lines = [...h.text];
      if (m.type === 'check') {
        lines.push(taking(v) ? `That’s better than ${name(v.high.seat)}’s bid of ${v.high.amount} suggests, so you should be the one who gets the kitty and picks trump.` : `It isn’t enough to raise ${name(v.high.seat)}, but it might be worth another look.`, checkWords(v));
        return { move: m, title: taking(v) ? `Check, and take the bid at ${v.high.amount}` : 'Check', lines };
      }
      if (m.type === 'pass') {
        if (partnerHasIt(v)) lines.push(`${name(v.high.seat)} is your partner and already has the bid at ${v.high.amount}. ${E.canCheck(v) && taking(v) ? 'You could check to take it from them, but your hand isn’t clearly better, so let them have it.' : 'Raising it would only make your own side’s job harder.'}`);
        else lines.push(v.high ? `The next bid would have to be ${lo}, which is more than you can count on. If you win the bid and miss it, you lose all of it.` : `That’s not enough to open the bidding, which usually starts around ${usual}.`);
        return { move: m, title: 'Pass', lines };
      }
      const bid = m.amount;
      if (alone && !v.high) lines.push('Everyone else passed, so a low bid is enough to win it.');
      else if (bid > h.about) lines.push(`${bid} is a small stretch, but the kitty often helps, and passing gives the others the choice of trump.`);
      else lines.push(`${bid} is ${v.high ? 'the least you can bid' : 'a good opening'}, and it leaves you ${h.about - bid ? `about ${h.about - bid} points of room` : 'just enough room'}.`);
      if (!v.high && !alone && !E.isCall(v) && taking(v) && bid > usual) lines.push('Opening a bit high makes it harder for the other side to get in, and your partner can still check to take it over at the same price.');
      return { move: m, title: `Bid ${bid}`, lines };
    }

    function reviewBid(v, m, adv) {
      const h = handWords(v), lo = E.minBid(v), same = adv.move.type === m.type && adv.move.amount === m.amount;
      if (same) return { good: 2, title: m.type === 'pass' ? 'Yes, I’d pass too' : m.type === 'check' ? 'Yes, I’d check too' : 'Yes, that’s what I’d bid', lines: adv.lines };
      if (m.type === 'check') {
        const better = h.points >= v.high.amount + 5;
        return taking(v) ? { good: better ? 2 : h.points < v.high.amount - 5 ? 0 : 1, title: better ? 'That’s reasonable' : 'I’d leave it with your partner', lines: [...h.text, better ? checkWords(v) : `${name(v.high.seat)} bid ${v.high.amount} and probably has the better hand. Checking would make you play it instead.`] }
          : { good: 2, title: 'That works', lines: [checkWords(v), ...h.text] };
      }
      if (m.type === 'pass' && adv.move.type === 'check') return { good: 1, title: 'You could check instead', lines: [h.text[1], checkWords(v)] };
      if (m.type === 'pass') {
        if (partnerHasIt(v)) return { good: 1, title: 'That’s safe', lines: [`${name(v.high.seat)} is your partner and has the bid, so nothing is lost. Your hand is strong enough that I’d take over, though.`, h.text[0]] };
        const room = h.points - (adv.move.amount || h.points);
        return { good: room > 10 ? 0 : 1, title: room > 10 ? 'You have more than you think' : 'That’s cautious', lines: [...h.text, `I’d bid ${adv.move.amount}. If you pass, someone else gets the kitty and picks trump.`] };
      }
      const odds = `A hand like this makes ${m.amount} ${tenths(chance(h, m.amount)).replace('nearly every one', 'nearly every time').replace('almost none', 'almost never')}${/in 10/.test(tenths(chance(h, m.amount))) ? ' times' : ''}.`;
      if (partnerHasIt(v)) return { good: 0, title: 'You’d be bidding against your partner', lines: [`${name(v.high.seat)} already has the bid for your side at ${v.high.amount}. Going to ${m.amount} means your side has to take more points${v.cfg.scoreBid ? '' : ' for the same reward'}.${E.canCheck(v) && taking(v) ? ' If you want the bid, check instead: you get it without raising it.' : ''}`, odds] };
      if (m.amount > h.points + 7) return { good: m.amount > h.points + 20 ? 0 : 1, title: m.amount > h.points + 20 ? 'That’s a big risk' : 'That’s a stretch', lines: [...h.text, `${odds} If you miss, you go down ${m.amount}.`] };
      if (v.high && m.amount > lo) return { good: 1, title: 'You can get it for less', lines: [`Your hand can stand ${m.amount}, but ${lo} is enough to take the lead. Bidding more than you need only raises what you have to make.`, 'A jump can scare the others off, so some players do it on purpose.'] };
      if (!v.high && adv.move.type === 'bid' && m.amount < adv.move.amount - 10) return { good: 2, title: 'That’s a low start', lines: [h.text[1], `Someone will most likely go over ${m.amount}, and you can bid again when they do. Opening at ${adv.move.amount} tells your partner more, and makes it harder for the others to get in.`] };
      return { good: 2, title: 'That’s reasonable', lines: [...h.text, odds, ...(adv.move.type === 'bid' ? [`I’d say ${adv.move.amount}, but it’s close.`] : ['I’d pass, but it’s close.'])] };
    }

    /* ---------- the kitty ---------- */

    function planWords(v, m) {
      const hand = v.hands[v.me], t = m.trump, keep = hand.filter(c => !m.discards.includes(c)), tr = keep.filter(c => E.suit(c, t) === t), w = [];
      const top = [1, 14, 13].filter(n => keep.includes(t + n)), empty = E.COLORS.filter(c => c !== t && hand.some(x => x[0] === c && x !== 'bird') && !keep.some(x => x[0] === c && x !== 'bird'));
      w.push(`With ${NAME[t]} as trump you keep ${tr.length} of them${keep.includes('bird') ? ', counting the Bird' : ''}${top.length ? `, with the ${join(top)}` : ''}. Plenty of trump is what lets you control the round.`);
      if (empty.length) w.push(`You’d be out of ${join(empty.map(c => NAME[c]))}, so when ${empty.length > 1 ? 'either is' : 'it is'} led you can trump it.`);
      const pts = E.sum(m.discards);
      if (pts) w.push(v.cfg.kittyTo === 'last' ? `The ${pts} points you throw out go to whoever takes the last hand, so save a strong card for the end.` : `The ${pts} points you throw out count for you no matter what, so it’s a safe place for point cards that could lose.`);
      const aces = keep.filter(c => c !== 'bird' && c.slice(1) === '1' && c[0] !== t);
      if (aces.length) w.push(`Hold on to ${join(aces.map(cn))}: nothing beats a 1 except trump.`);
      if (m.call) w.push(keep.includes(m.call) ? `You hold ${cn(m.call)} yourself, so calling it means you play alone against the other three. You keep all the points, but nobody helps you.` : callWords(m, t));
      return w;
    }
    const callWords = (m, t) => {
      const c = m.call;
      if (c === 'bird') return 'Call the Bird: it’s worth 20 points and it’s trump, so whoever has it brings both to your side.';
      if (c[0] === t) return `Call ${cn(c)}: ${+c.slice(1) === 1 || +c.slice(1) >= 13 ? 'it’s one of the best trump you’re missing, so it helps you instead of beating you' : 'it’s a trump you’re missing, so your partner will have at least one'}.`;
      return `Call ${cn(c)}: ${c.slice(1) === '1' ? `it wins a ${NAME[c[0]]} hand for your side` : `it gets you a partner with ${NAME[c[0]]}, though it won’t win much by itself`}.`;
    };
    const spreadOut = v => join(E.COLORS.map(t => `${v.hands[v.me].filter(c => c[0] === t && c !== 'bird').length} ${NAME[t]}`));
    function askWords(v, mine) {
      const a = E.askOrNot(v, mine, 90), mate = name((v.me + 2) % 4);
      return { a, lines: [`You have ${spreadOut(v)}${v.hands[v.me].includes('bird') ? ', plus the Bird' : ''}.`, `I played it both ways through 90 likely deals. If ${mate} calls trump you make ${v.high.amount} in ${tenths(a.ask)}, and if you pick it’s ${tenths(a.own)}.`] };
    }
    function adviseColor(v) {
      const h = v.hands[v.me], t = E.longColor(h, v.cfg), n = h.filter(c => c[0] === t && c !== 'bird').length, top = [1, 14, 13].filter(x => h.includes(t + x));
      return { move: { type: 'color', trump: t }, title: `Call ${NAME[t]}`, lines: [`You have ${spreadOut(v)}.`, `${name(v.high.seat)} asks when their hand is strong in every color but long in none. What helps most is a color you have a lot of, and ${NAME[t]} is your best at ${n}${top.length ? `, with the ${join(top)}` : ''}.`, v.cfg.shortDeck ? 'Without the 6s, 7s and 8s, high cards count for a bit more than usual.' : 'High cards are nice, but length matters more.'] };
    }
    function adviseKitty(v) {
      const m = E.bot(v, 5);
      if (m.type === 'ask') { const mine = E.bot({ ...v, cfg: { ...v.cfg, partnerTrump: false } }, 5); return { move: m, mine, title: `Let ${name((v.me + 2) % 4)} call trump`, lines: ['Your hand doesn’t have a color that’s long enough to make a good trump.', ...askWords(v, mine).lines] }; }
      if (m.type === 'moon') return { move: m, title: 'Shoot the moon', lines: moonWords(v, E.moonChance(v, 60)) };
      return { move: m, title: `Make ${NAME[m.trump]} trump${m.call ? (v.hands[v.me].includes(m.call) ? ' and go alone' : ` and call ${cn(m.call)}`) : ''}`, lines: [`Throw out ${join(m.discards.map(cn))}.`, ...planWords(v, m)] };
    }
    function reviewKitty(v, m, adv) {
      const p = x => ({ t: x.trump, d: x.discards, call: x.call }), [a, b] = E.tryPlans(v, [p(adv.move), p(m)], 80), hand = v.hands[v.me], lines = [];
      const same = m.trump === adv.move.trump && m.call === adv.move.call && m.discards.every(c => adv.move.discards.includes(c));
      if (same) return { good: 2, title: 'Yes, that’s just what I’d do', lines: planWords(v, m) };
      const thrown = m.discards.filter(c => E.suit(c, m.trump) === m.trump), aces = m.discards.filter(c => c !== 'bird' && c.slice(1) === '1' && c[0] !== m.trump);
      const count = t => hand.filter(c => E.suit(c, t) === t).length;
      if (thrown.length) lines.push(`You’re throwing out ${join(thrown.map(cn))}, which ${thrown.length > 1 ? 'are' : 'is'} trump. Trump is the last thing you want to give up.`);
      if (aces.length) lines.push(`${cap(join(aces.map(cn)))} would win a hand for you, so ${aces.length > 1 ? 'they’re' : 'it’s'} usually worth keeping.`);
      if (m.trump !== adv.move.trump) lines.push(`You have ${count(m.trump)} ${NAME[m.trump]} and ${count(adv.move.trump)} ${NAME[adv.move.trump]}, counting the Bird if you have it. I’d make ${NAME[adv.move.trump]} trump.`);
      const loss = (a.s - b.s) / 80, worse = a.make - b.make;
      const odds = `I played both plans through 80 likely deals. Yours makes ${v.high.amount} in ${tenths(b.make)}, and mine in ${tenths(a.make)}.`;
      if (loss < 12) return { good: 2, title: 'That’s a good plan', lines: [...(lines.length ? lines : planWords(v, m)), odds] };
      if (m.call && m.call !== adv.move.call) lines.push(hand.includes(m.call) && !hand.includes(adv.move.call) ? `Calling ${cn(m.call)} puts you alone against three. I’d want a partner here. ${callWords(adv.move, adv.move.trump)}` : hand.includes(adv.move.call) ? `This hand is strong enough to play alone, so I’d call ${cn(adv.move.call)}, which you hold yourself.` : `I’d call something else. ${callWords(adv.move, adv.move.trump)}`);
      const swap = adv.move.discards.filter(c => !m.discards.includes(c));
      if (m.trump === adv.move.trump && swap.length) lines.push(`I’d throw out ${join(swap.map(cn))} instead of ${join(m.discards.filter(c => !adv.move.discards.includes(c)).map(cn))}.`);
      return { good: worse > .15 || loss > 40 ? 0 : 1, title: worse > .15 || loss > 40 ? 'I’d think again' : 'It could work, but there’s something better', lines: [...lines, odds] };
    }

    /* ---------- the rest ---------- */

    function adviseRedeal(v) {
      const h = handWords(v), m = E.bot(v, 5);
      return { move: m, title: m.yes ? 'Ask for a redeal' : 'Keep this hand', lines: [...h.text, m.yes ? 'That’s weak, and a new deal costs you nothing.' : 'That’s better than most new hands would be.'] };
    }

    /* ---------- shooting the moon ---------- */

    const moonWords = (v, p) => [`I played it out through 60 likely deals, and a hand like this takes every hand in ${tenths(p)}. The others will fight harder than that, so I’d want it to be at least 8 in 10.`,
      `It’s 400 points up or 400 down, so missing it hurts more than losing a normal bid.`];
    function adviseShow(v) {
      const c = E.bestShow(v.hands[v.me], E.weights(v)), n = v.hands[v.me].filter(x => x[0] === c[0] && x !== 'bird').length;
      return { move: { type: 'show', card: c }, title: `Show ${cn(c)}`, lines: [`${cap(NAME[c[0]])} is your best trump color, with ${n} cards. Showing it tells your partner what you need.`, 'Which number you show doesn’t matter. They’ll give you a 1 if they have one, or a trump if they don’t.'] };
    }
    function adviseGive(v) {
      const c = E.bestGive(v.hands[v.me], v.shown, v.cfg), t = v.shown === 'bird' ? null : v.shown[0], one = c !== 'bird' && c.slice(1) === '1';
      return { move: { type: 'give', card: c }, title: `Give ${cn(c)}`, lines: [`${name(v.high.seat)} showed you ${cn(v.shown)}, so ${t ? `${NAME[t]} will most likely be trump` : 'trump could be any color'}.`,
        one ? (c[0] === t ? 'The 1 of trump is the best card there is. Nothing can beat it.' : `A 1 can only be beaten by trump, so it’s the best help you have${v.hands[v.me].some(x => t && E.suit(x, t) === t) ? ', even ahead of a lower trump' : ''}.`) : t && E.suit(c, t) === t ? 'You have no 1s, so give your highest trump.' : 'You have no 1s and no trump, so give your highest card.'] };
    }

    function advise(v) {
      if (v.phase === 'ask') return adviseColor(v);
      if (v.phase === 'show') return adviseShow(v);
      if (v.phase === 'give') return adviseGive(v);
      if (v.phase === 'redeal') return adviseRedeal(v);
      if (v.phase === 'bid') {
        if (E.canMoon(v) && E.bot(v, 5).type === 'moon') return { move: { type: 'moon' }, title: 'Shoot the moon', lines: [handWords(v).text[0], ...moonWords(v, E.moonChance(v, 60))] };
        return adviseBid(v);
      }
      if (v.phase === 'kitty') return adviseKitty(v);
      if (E.canClaim(v)) return { move: { type: 'claim' }, title: 'Take the rest', lines: ['Every card you have left is certain to win, whatever the others hold and whatever order you play them in. Lay them down and take the remaining points.'] };
      return advisePlay(v);
    }
    // good: 2 fine, 1 not best, 0 a mistake
    function review(v, m, adv = advise(v)) {
      if (m.type === 'moon') { const p = E.moonChance(v, 60), ok = adv.move.type === 'moon' || p >= .8; return { good: ok ? 2 : p > .6 ? 1 : 0, title: ok ? 'Go for it' : p > .6 ? 'That’s risky' : 'I’d think again', lines: [...moonWords(v, p), ...(ok ? [] : [`I’d ${adv.move.type === 'bid' ? `bid ${adv.move.amount}` : adv.move.type === 'trump' ? 'play it as a normal bid' : adv.move.type} instead.`])] }; }
      if (adv.move.type === 'moon' && m.type !== 'moon') return { good: 1, title: 'You could shoot the moon', lines: adv.lines };
      if (v.phase === 'show') return m.card[0] === adv.move.card[0] && m.card !== 'bird' ? { good: 2, title: 'Yes, show that color', lines: adv.lines } : { good: 0, title: 'I’d show another color', lines: [`Showing ${cn(m.card)} makes your partner think ${m.card === 'bird' ? 'you haven’t picked a color' : `${NAME[m.card[0]]} is trump`}. I’d show ${cn(adv.move.card)}.`, ...adv.lines] };
      if (v.phase === 'give') return m.card === adv.move.card ? { good: 2, title: 'Yes, that’s the one', lines: adv.lines } : { good: 0, title: 'You have a better card to give', lines: [`I’d give ${cn(adv.move.card)}.`, ...adv.lines] };
      if (v.phase === 'redeal') return m.yes === adv.move.yes ? { good: 2, title: 'I agree', lines: adv.lines } : { good: 1, title: `I’d ${adv.move.yes ? 'ask for a redeal' : 'keep it'}`, lines: adv.lines };
      if (v.phase === 'bid') return reviewBid(v, m, adv);
      if (v.phase === 'ask') {
        const count = t => v.hands[v.me].filter(c => c[0] === t && c !== 'bird').length;
        return m.trump === adv.move.trump ? { good: 2, title: 'Yes, that’s the one', lines: adv.lines } : { good: count(m.trump) >= count(adv.move.trump) ? 1 : 0, title: 'There’s a better color to call', lines: [`You have ${count(m.trump)} ${NAME[m.trump]} and ${count(adv.move.trump)} ${NAME[adv.move.trump]}.`, ...adv.lines.slice(1)] };
      }
      if (m.type === 'ask') {
        if (adv.move.type === 'ask') return { good: 2, title: 'Yes, let them pick', lines: adv.lines };
        const w = askWords(v, adv.move), ok = w.a.by > -5;
        return { good: ok ? 2 : w.a.by > -30 ? 1 : 0, title: ok ? 'That works too' : 'I’d pick it yourself', lines: [...w.lines, ok ? 'It comes out about the same either way.' : `Your ${NAME[adv.move.trump]} is good enough for trump, and you know exactly what you have.`] };
      }
      if (v.phase === 'kitty') {
        if (adv.move.type !== 'ask') return reviewKitty(v, m, adv);
        const w = reviewKitty(v, m, { move: adv.mine });
        return { ...w, good: Math.min(w.good, 1), title: w.good === 2 ? 'Good, but there’s another way' : w.title, lines: [...w.lines, `You could also let ${name((v.me + 2) % 4)} call trump. ${adv.lines[0]}`] };
      }
      if (adv.move.type === 'claim') return { good: 1, title: 'You can save time here', lines: adv.lines };
      return reviewPlay(v, m.card, adv);
    }

    // Who took a finished hand, and why.
    function trick(v, k) {
      const T = v.trump, c = k.plays.find(p => p.seat === k.winner).card, led = E.suit(k.plays[0].card, T), pts = E.sum(k.plays.map(p => p.card)), s = E.suit(c, T);
      const n = k.plays.filter(p => E.suit(p.card, T) === T).length;
      const how = s === T && led !== T ? `${cn(c)} is ${n > 1 ? 'the highest trump' : 'trump'}, and trump beats any ${NAME[led]}` : `${cn(c)} is the highest ${s === T ? 'trump' : NAME[led]}${s !== T && led !== T ? ' and nobody trumped' : ''}`;
      const you = k.winner === v.me;
      return { title: `${you ? 'You take' : `${name(k.winner)} takes`} it${pts ? ` for ${pts} points` : ''}`, lines: [`${cap(how)}. ${you ? 'You lead' : `${name(k.winner)} leads`} next.`] };
    }

    return { advise, review, trick, cardName: cn };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = make; else root.RoostCoach = make;
})(typeof self !== 'undefined' ? self : this);
