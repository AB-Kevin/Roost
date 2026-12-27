/* One room: who is in it, who sits where, and the game they are playing. Nothing here knows about
   Cloudflare or the network, so it can be tested by itself. The full game never leaves this file
   except to spectators: each player is sent only what the engine's view() says they may see. */
import E from '../../web/engine.js';

export const PROTOCOL = 1;                    // raise this when older apps can no longer join
const DAY = 864e5, AWAY = 60e3;

/* ---------- checking what people send ---------- */

const text = (x, max) => typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, '').trim().slice(0, max) : '';
const whole = (x, lo, hi, or) => Number.isInteger(x) && x >= lo && x <= hi ? x : or;
const oneOf = (x, list, or) => list.includes(x) ? x : or;
const isSeat = s => Number.isInteger(s) && s >= 0 && s < 4;

export function cleanRules(r) {
  r = r && typeof r === 'object' ? r : {};
  const q = r.redeal && typeof r.redeal === 'object' ? r.redeal : {}, yes = x => x === true;
  return {
    partners: oneOf(r.partners, ['set', 'call'], 'set'), target: whole(r.target, 5, 100000, 1000), spread: yes(r.spread), spreadBy: whole(r.spreadBy, 5, 100000, 1000),
    mustTake: yes(r.mustTake), scoreBid: yes(r.scoreBid), shortDeck: yes(r.shortDeck), lastHand: oneOf(r.lastHand, [20, 0], 20), kittyTo: oneOf(r.kittyTo, ['bidder', 'last'], 'bidder'),
    partnerTrump: r.partnerTrump !== false, openKitty: yes(r.openKitty), kittySeconds: whole(r.kittySeconds, 1, 60, 7), birdRank: oneOf(r.birdRank, ['mid', 'high', 'low'], 'mid'),
    check: oneOf(r.check, ['take', 'stay', 'off'], 'take'), moon: oneOf(r.moon, ['before', 'after', 'off'], 'before'),
    redeal: { on: q.on !== false, points: whole(q.points, 0, 100, 5), high: whole(q.high, 5, 14, 12), join: oneOf(q.join, ['or', 'and'], 'or') }
  };
}

// Only the parts of a move that the engine knows, so nothing odd is ever stored.
function cleanMove(m) {
  if (!m || typeof m !== 'object') return null;
  const cards = x => Array.isArray(x) && x.length <= 20 ? x.filter(c => typeof c === 'string' && c.length < 6) : undefined;
  const card = x => typeof x === 'string' && x.length < 6 ? x : undefined;
  return { type: text(m.type, 12), amount: Number.isInteger(m.amount) ? m.amount : undefined, card: card(m.card), call: card(m.call), trump: card(m.trump), yes: m.yes === true, discards: cards(m.discards), hand: cards(m.hand) };
}

const BOT_NAMES = ['Clarence', 'Jimmy', 'Sally', 'Mabel'];

export class Room {
  constructor(state) { this.s = state; }

  static make(code, now) {
    return new Room({ code, made: now, used: now, host: null, link: '', watching: true, rules: cleanRules({}), seats: [null, null, null, null], people: {}, keys: {}, count: 0, g: null, ready: [], peek: null, last: null, n: 0, nextAt: null });
  }

  /* ---------- people ---------- */

  // key is a secret kept on the person's own device. Coming back with the same one gives them their place again.
  join(key, name, now) {
    const s = this.s;
    let id = s.keys[key];
    if (!id) {
      if (Object.keys(s.people).length >= 40) throw new Error('This room is full');
      id = 'p' + (++s.count); s.keys[key] = id;
      s.people[id] = { name: text(name, 14) || `Guest ${s.count}`, on: true, watch: false };
    }
    const p = s.people[id];
    p.on = true; delete p.left;
    p.name = this.freeName(text(name, 14) || p.name, id);
    const at = this.seatOf(id);
    if (at >= 0) { s.seats[at].name = p.name; s.seats[at].sub = false; }
    if (!s.host || !s.people[s.host]) s.host = id;
    s.used = now;
    this.plan(now);
    return id;
  }
  // Two people with one name would be hard to tell apart.
  freeName(name, id) {
    const taken = Object.entries(this.s.people).filter(([i, p]) => i !== id && p.name).map(([, p]) => p.name.toLowerCase());
    let out = name;
    for (let k = 2; taken.includes(out.toLowerCase()); k++) out = `${name.slice(0, 11)} ${k}`;
    return out;
  }
  gone(id, now) {
    const p = this.s.people[id];
    if (p) { p.on = false; p.left = now; this.s.used = now; this.dealIfReady(now); }
  }
  seatOf(id) { return this.s.seats.findIndex(x => x && x.id === id); }

  // If the host has been away for a minute, someone at the table takes over.
  checkHost(now) {
    const s = this.s, h = s.people[s.host], was = s.host;
    if (h && (h.on || now - (h.left || 0) < AWAY)) return false;
    const seated = s.seats.filter(x => x && x.id && s.people[x.id]?.on).map(x => x.id), rest = Object.keys(s.people).filter(id => s.people[id].on);
    s.host = seated[0] || rest[0] || s.host;
    return s.host !== was;
  }

  /* ---------- what people ask for ---------- */

  // Returns true if everyone should be told about the change. Throws with a plain reason if it is not allowed.
  handle(id, msg, now) {
    const s = this.s, me = s.people[id], host = s.host === id, seat = this.seatOf(id), no = why => { throw new Error(why); };
    if (!me) no('You are not in this room');
    s.used = now;
    this.checkHost(now);
    const hostOnly = () => { if (s.host !== id) no('Only the host can do that'); };
    switch (msg.t) {
      case 'name': {
        me.name = this.freeName(text(msg.name, 14) || me.name, id);
        if (seat >= 0) s.seats[seat].name = me.name;
        return true;
      }
      case 'sit': {
        if (!isSeat(msg.seat)) no('There is no such seat');
        const there = s.seats[msg.seat];
        if (there && there.id === id) return false;
        if (there && !there.bot && !there.sub) no('Someone is already sitting there');
        if (s.g && !there) no('Wait for the next game');
        if (s.g && me.saw === this.dealId()) no('You have seen everyone’s cards, so you can sit down after the next deal');
        if (s.g && seat >= 0) no('You are already playing');
        if (seat >= 0) s.seats[seat] = null;
        s.seats[msg.seat] = { id, name: me.name }; me.watch = false;
        this.plan(now);
        return true;
      }
      case 'stand': {
        if (seat < 0) return false;
        this.leaveSeat(seat); this.plan(now);
        return true;
      }
      case 'watch': {
        if (msg.on && !s.watching) no('The host has turned spectators off');
        if (msg.on && seat >= 0) { if (s.g) no('Leave your seat first'); s.seats[seat] = null; }
        me.watch = !!msg.on;
        if (me.watch && s.g) me.saw = this.dealId();
        if (s.nextAt === null) this.plan(now);
        return true;
      }
      case 'leave': {
        if (seat >= 0) this.leaveSeat(seat);
        delete s.people[id];
        for (const k of Object.keys(s.keys)) if (s.keys[k] === id) delete s.keys[k];
        this.dealIfReady(now);
        if (host) { s.host = null; this.checkHost(now); if (!s.people[s.host]) s.host = Object.keys(s.people)[0] || null; }
        this.plan(now);
        return true;
      }
      case 'rules': hostOnly(); if (s.g) no('The rules are locked during a game'); s.rules = cleanRules(msg.rules); return true;
      case 'link': {
        hostOnly();
        const link = text(msg.link, 300);
        if (link && !/^https:\/\/[^\s"'<>]+$/.test(link)) no('Paste a link that starts with https://');
        s.link = link;
        return true;
      }
      case 'watching': {
        hostOnly(); s.watching = !!msg.on;
        if (!s.watching) for (const p of Object.values(s.people)) p.watch = false;
        return true;
      }
      case 'bot': {
        hostOnly();
        if (!isSeat(msg.seat)) no('There is no such seat');
        const there = s.seats[msg.seat];
        if (there && !there.bot) no('Someone is sitting there');
        if (msg.on === false) { if (s.g) no('A bot is needed there until the game ends'); s.seats[msg.seat] = null; return true; }
        const taken = s.seats.filter(Boolean).map(x => x.name);
        s.seats[msg.seat] = { bot: true, name: there?.name || BOT_NAMES.find(n => !taken.includes(n)) || 'Bot', level: whole(msg.level, 1, 5, there?.level || 4), style: whole(msg.style, 1, 5, there?.style || 3) };
        if (s.g) this.tidyBots();
        return true;
      }
      // The host can have a bot play for someone who has dropped out, until they come back.
      case 'sub': {
        hostOnly();
        const there = isSeat(msg.seat) && s.seats[msg.seat];
        if (!there || there.bot || s.people[there.id]?.on) no('They are still here');
        there.sub = true; this.plan(now);
        return true;
      }
      case 'start': {
        hostOnly();
        if (s.g && s.g.phase !== 'gameOver') no('A game is already going');
        if (s.seats.some(x => !x)) no('Fill every seat first. You can add bots.');
        s.g = E.newGame(s.rules, Math.floor(Math.random() * 4)); s.peek = null; s.ready = []; s.last = { type: 'deal' }; s.n++;
        this.newDeal(now);
        return true;
      }
      case 'end': hostOnly(); s.g = null; s.peek = null; s.last = null; s.nextAt = null; s.ready = []; s.n++; return true;
      // Anyone at the table may look at the hand before the one being played. It stays out until it is put back.
      case 'peek': {
        if (seat < 0 || !s.g) no('Only players can do that');
        if (!msg.on) { if (s.peek === null) return false; s.peek = null; this.plan(now); return true; }
        // Just after a hand is finished it is still on the table, so the one before it is the last hand.
        const top = s.g.tricks.length - 1, at = msg.at === top - 1 && !s.g.trick.length ? top - 1 : top;
        if (s.peek !== null) return false;
        if (s.g.phase !== 'play' || at < 0) no('There is no last hand to show');
        s.peek = { at, by: seat }; this.plan(now);
        return true;
      }
      case 'move': return this.move(seat, cleanMove(msg.move), now);
    }
    no('Your copy of Roost doesn’t match this room. Update it and try again.');
  }

  leaveSeat(seat) {
    const s = this.s, x = s.seats[seat];
    // Mid-game a bot takes the cards, so the others can finish.
    s.seats[seat] = s.g && s.g.phase !== 'gameOver' ? { bot: true, name: x.name, level: 4, style: 3 } : null;
    if (s.g) this.tidyBots();
  }

  /* ---------- playing ---------- */

  dealId() { return this.s.g ? `${this.s.g.round}.${this.s.deals || 0}` : ''; }
  newDeal(now) {
    const s = this.s;
    s.deals = (s.deals || 0) + 1;
    for (const p of Object.values(s.people)) if (p.watch) p.saw = this.dealId();
    this.tidyBots(); this.plan(now);
  }
  isBot(seat) { const x = this.s.seats[seat]; return !x || x.bot || x.sub; }
  tidyBots() {
    this.s.seats.forEach((x, i) => { if (x && x.bot) this.s.g.hands[i] = E.tidy(this.s.g.hands[i], E.habit(x.name, x.level)); });
  }

  move(seat, m, now) {
    const s = this.s, no = why => { throw new Error(why); };
    if (seat < 0) no('You are not playing');
    if (!s.g || !m) no('There is no game yet');
    // Sorting your own cards is nobody else's business.
    if (m.type === 'arrange') { s.g = E.act(s.g, seat, m); return false; }
    if (s.peek !== null && !s.g.trick.length && (m.type === 'play' || m.type === 'claim')) no('Put the last hand back first');
    // The next cards are dealt once everyone at the table has seen how the round went.
    if (m.type === 'nextRound') {
      if (!['roundOver', 'passedOut', 'thrownIn'].includes(s.g.phase)) no('The round is not over');
      if (!s.ready.includes(seat)) s.ready.push(seat);
      this.dealIfReady(now);
      return true;
    }
    this.apply(seat, m, now);
    return true;
  }
  waitingOn() { return this.s.seats.map((x, i) => x && x.id && !x.sub && this.s.people[x.id]?.on && !this.s.ready.includes(i) ? i : -1).filter(i => i >= 0); }
  dealIfReady(now) {
    const s = this.s;
    if (s.g && s.g.turn === null && s.g.phase !== 'gameOver' && s.ready.length && !this.waitingOn().length) this.apply(s.ready[0], { type: 'nextRound' }, now);
  }
  apply(seat, m, now) {
    const s = this.s, before = s.g;
    s.g = E.act(before, seat, m);
    s.n++;
    s.last = { type: m.type, seat };
    if (m.type === 'play') {
      const t = s.g.trick.length ? s.g.trick : s.g.tricks[s.g.tricks.length - 1].plays, p = t[t.length - 1];
      s.last = { type: 'play', seat: p.seat, card: p.card, from: p.from, of: p.of };
    }
    if (m.type === 'nextRound') { s.peek = null; s.ready = []; this.newDeal(now); return; }
    if (s.g.turn === null) s.peek = null;
    this.tidyBots(); this.plan(now);
  }

  // When the next bot should act, leaving people time to see what just happened.
  plan(now) {
    const s = this.s, g = s.g;
    s.nextAt = null;
    if (!g || s.peek !== null) return;
    const players = s.seats.some(x => x && x.id && s.people[x.id]?.on);
    if (!players && !(s.watching && Object.values(s.people).some(p => p.on && p.watch))) return;   // nobody is here, so wait
    if (g.turn === null) {
      // With only spectators here, nobody can press Next round, so it comes by itself once they have had time to look.
      if (!players && g.phase !== 'gameOver') s.nextAt = now + (g.phase === 'roundOver' ? 15000 : 5000);
      return;
    }
    if (!this.isBot(g.turn)) return;
    let wait = 1300;
    if (g.phase === 'redeal') wait = 700;
    if (g.phase === 'play' && s.last?.type === 'play') wait = 1500 + (g.trick.length ? 0 : 1500);
    if (g.phase === 'kitty') wait = 1900 + (g.cfg.openKitty && !g.asked ? g.cfg.kittySeconds * 1000 : 0);
    s.nextAt = now + wait;
  }
  // Called when nextAt comes. Returns true if a bot did something.
  tick(now) {
    const s = this.s;
    if (s.nextAt === null || now < s.nextAt - 20) return false;
    s.nextAt = null;
    const seat = s.g?.turn;
    if (seat === null && s.g.phase !== 'gameOver') { this.apply(0, { type: 'nextRound' }, now); return true; }
    if (seat === null || seat === undefined || !this.isBot(seat)) return false;
    const x = s.seats[seat] || {};
    this.apply(seat, E.bot(E.view(s.g, seat), x.level || 4, Math.random, x.style || 3), now);
    return true;
  }

  /* ---------- what each person sees ---------- */

  stateFor(id) {
    const s = this.s, me = s.people[id], seat = this.seatOf(id), all = Object.entries(s.people);
    let g = null;
    if (s.g && seat >= 0) {
      g = E.view(s.g, seat);
      // Nobody else is told whose hand is poor enough for a redeal unless they ask for one.
      if (g.phase === 'redeal' && g.turn !== seat) { g.turn = null; }
      delete g.asking;
      // The bidder is holding the kitty, so they may be told which cards it was.
      if (g.phase === 'kitty' && s.g.high.seat === seat) g.kitty = s.g.kitty.slice();
    } else if (s.g && me.watch && s.watching) g = JSON.parse(JSON.stringify(s.g));
    if (g) { delete g.reads; delete g.sly; }
    return {
      t: 'state', n: s.n, you: { id, seat: seat < 0 ? null : seat, host: s.host === id, watch: !!me.watch, name: me.name },
      room: {
        code: s.code, link: s.link, watching: s.watching, rules: s.rules, playing: !!s.g, over: s.g?.phase === 'gameOver', host: s.people[s.host]?.name || '', waitingOn: s.g && s.g.turn === null ? this.waitingOn() : [],
        seats: s.seats.map(x => x && (x.bot ? { name: x.name, bot: true, level: x.level, style: x.style } : { name: x.name, on: !!s.people[x.id]?.on, sub: !!x.sub })),
        watchers: all.filter(([, p]) => p.watch && p.on).map(([, p]) => p.name),
        waiting: all.filter(([i, p]) => p.on && !p.watch && this.seatOf(i) < 0).map(([, p]) => p.name)
      },
      g, last: g ? s.last : null, peek: s.peek
    };
  }

  // The next time something should happen by itself: a bot's turn, or passing on the host's job.
  wakeAt() {
    const s = this.s, h = s.people[s.host], times = [];
    if (s.nextAt !== null) times.push(s.nextAt);
    if (h && !h.on && Object.values(s.people).some(p => p.on)) times.push((h.left || 0) + AWAY + 50);
    return times.length ? Math.min(...times) : null;
  }
  // Rooms nobody has used for a day are thrown away.
  expiresAt() { return this.s.used + DAY; }
}
