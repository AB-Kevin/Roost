// Plays whole games through a room the way the network would, and checks what each person is sent.
import assert from 'node:assert/strict';
import E from '../../web/engine.js';
import { Room, cleanRules } from '../src/room.js';

let now = 1e12, checks = 0;
const ok = (x, why) => { checks++; assert.ok(x, why); };
const refuse = (f, like) => { checks++; assert.throws(f, like); };
const SECRET = /"(bird|[kryg]\d+)"/g;

function room(rules = {}, people = ['Amos', 'Ruth'], bots = [2, 3]) {
  const r = Room.make('BCDFG', now), ids = people.map((n, i) => r.join('key-' + n + '-0123456789', n, now));
  r.handle(ids[0], { t: 'rules', rules: { redeal: { on: true }, ...rules } }, now);
  ids.forEach((id, i) => r.handle(id, { t: 'sit', seat: i }, now));
  for (const s of bots) r.handle(ids[0], { t: 'bot', seat: s, level: 3, style: 4 }, now);
  return [r, ids];
}

// Every card a player is sent must be one they could know about.
function checkSecrets(r, id, seat) {
  const st = JSON.parse(JSON.stringify(r.stateFor(id))), full = r.s.g, v = st.g;
  if (!v || ['roundOver', 'gameOver'].includes(full.phase)) return;
  const known = new Set([...full.hands[seat], ...full.trick.map(p => p.card), ...full.tricks.flatMap(k => k.plays.map(p => p.card))]);
  if (full.high?.seat === seat) { full.discards.forEach(c => known.add(c)); if (full.phase === 'kitty') full.kitty.forEach(c => known.add(c)); }
  if (full.called) known.add(full.called);
  if (full.phase === 'thrownIn') full.thrown.hand.forEach(c => known.add(c));
  if (full.cfg.openKitty && ['kitty', 'ask', 'play'].includes(full.phase)) full.kitty.forEach(c => known.add(c));
  if (full.moon && full.high && [full.high.seat, (full.high.seat + 2) % 4].includes(seat)) [full.shown, full.given].forEach(c => c && known.add(c));
  if (full.sits === seat) full.laid.forEach(c => known.add(c));
  delete v.history; delete v.result;                       // the score sheet names called cards, which everyone saw
  const sent = JSON.stringify(st).match(SECRET) || [];
  for (const c of sent) ok(known.has(c.slice(1, -1)), `seat ${seat} was told about ${c} during ${full.phase}`);
  ok(v.hands.every((h, i) => i === seat || h === null), 'other hands are never sent');
  if (full.phase === 'redeal') ok(v.turn === seat ? full.turn === seat : v.turn === null, 'a poor hand stays private');
  ok(!('reads' in v) && !('sly' in v) && !('asking' in v), 'inner workings stay on the server');
}

function playOut(r, ids, rounds) {
  let steps = 0;
  while (r.s.g.phase !== 'gameOver' && r.s.g.round <= rounds) {
    ok(++steps < 4000 * rounds, 'the game keeps moving');
    ids.forEach((id, i) => { const s = r.seatOf(id); if (s >= 0) checkSecrets(r, id, s); });
    const g = r.s.g, at = g.turn === null ? null : g.turn;
    if (at === null) { for (const id of ids) if (r.seatOf(id) >= 0) r.handle(id, { t: 'move', move: { type: 'nextRound' } }, now); }
    else if (r.isBot(at)) { ok(r.s.nextAt !== null, 'a bot’s turn is always planned'); now = r.s.nextAt; ok(r.tick(now), 'the bot plays'); }
    else { const v = E.view(g, at); r.handle(r.s.seats[at].id, { t: 'move', move: E.bot(v, 3) }, now); }
  }
}

// Whole games under many different rules.
for (const rules of [{}, { partners: 'call' }, { openKitty: true, kittyTo: 'last' }, { partners: 'call', shortDeck: true, moon: 'after' }, { moon: 'after', mustTake: true, scoreBid: true, lastHand: 0 }, { check: 'stay', birdRank: 'low', spread: true, spreadBy: 300 }]) {
  for (const people of [['Amos', 'Ruth'], ['Amos', 'Ruth', 'Esther', 'Levi']]) {
    const [r, ids] = room({ ...rules, target: 500 }, people, people.length === 4 ? [] : [2, 3]);
    r.handle(ids[0], { t: 'start' }, now);
    playOut(r, ids, 6);
  }
}
// Shooting the moon, which computer players seldom do.
for (let i = 0; i < 12; i++) {
  const [r, ids] = room({ redeal: { on: false } }, ['Amos', 'Ruth', 'Esther', 'Levi'], []);
  r.handle(ids[0], { t: 'start' }, now);
  r.handle(r.s.seats[r.s.g.turn].id, { t: 'move', move: { type: 'moon' } }, now);
  playOut(r, ids, 1);
}

// Who may do what.
{
  const [r, [amos, ruth]] = room({ redeal: { on: false } });
  refuse(() => r.handle(ruth, { t: 'start' }, now), /host/);
  refuse(() => r.handle(ruth, { t: 'rules', rules: {} }, now), /host/);
  refuse(() => r.handle(ruth, { t: 'sit', seat: 0 }, now), /already/);
  refuse(() => r.handle(ruth, { t: 'sit', seat: '1' }, now), /no such seat/);
  refuse(() => r.handle(amos, { t: 'link', link: 'javascript:alert(1)' }, now), /https/);
  refuse(() => r.handle(amos, { t: 'link', link: 'https://x.com/"onclick=' }, now), /https/);
  r.handle(amos, { t: 'link', link: 'https://meet.example.com/abc' }, now);
  r.handle(amos, { t: 'start' }, now);
  refuse(() => r.handle(amos, { t: 'rules', rules: {} }, now), /locked/);
  const turn = r.s.g.turn, other = turn === 0 ? ruth : amos;
  if (turn < 2) refuse(() => r.handle(other, { t: 'move', move: { type: 'pass' } }, now), /not your turn/);
  refuse(() => r.handle(amos, { t: 'move', move: { type: 'arrange', hand: ['k1', 'k1'] } }, now), /not your cards/);
  refuse(() => r.handle(amos, { t: 'move', move: null }, now));
  refuse(() => r.handle(amos, { t: 'nonsense' }, now), /Update/);
  const hand = r.s.g.hands[0].slice().reverse();
  ok(r.handle(amos, { t: 'move', move: { type: 'arrange', hand } }, now) === false, 'sorting is not announced');
  assert.deepEqual(r.s.g.hands[0], hand);

  // Spectators see everything, everyone sees who they are, and the host can stop them.
  const levi = r.join('key-levi-0123456789', 'Levi', now), two = r.join('key-levi2-0123456789', 'levi', now);
  ok(r.s.people[two].name === 'levi 2', 'names stay different');
  ok(r.stateFor(levi).g === null, 'someone who is only in the room sees no cards');
  refuse(() => r.handle(levi, { t: 'peek', on: true }, now), /Only players/);
  refuse(() => r.handle(levi, { t: 'move', move: { type: 'pass' } }, now), /not playing/);
  r.handle(levi, { t: 'watch', on: true }, now);
  ok(r.stateFor(levi).g.hands.every(h => h && h.length >= 10), 'a spectator sees every hand');
  assert.deepEqual(r.stateFor(ruth).room.watchers, ['Levi']);
  refuse(() => r.handle(levi, { t: 'sit', seat: 2 }, now), /next deal/);
  refuse(() => r.handle(ruth, { t: 'watching', on: false }, now), /host/);
  r.handle(amos, { t: 'watching', on: false }, now);
  ok(r.stateFor(levi).g === null && r.stateFor(ruth).room.watchers.length === 0, 'spectators can be turned off');
  refuse(() => r.handle(levi, { t: 'watch', on: true }, now), /turned spectators off/);
  refuse(() => r.handle(levi, { t: 'sit', seat: 2 }, now), /next deal/);
  r.handle(two, { t: 'sit', seat: 3 }, now);
  ok(!r.isBot(3) && r.stateFor(two).g.hands[3].length >= 10, 'someone can take over from a bot');

  // Dropping out, a bot filling in, and coming back.
  r.gone(two, now);
  refuse(() => r.handle(amos, { t: 'sub', seat: 1 }, now), /still here/);
  r.handle(amos, { t: 'sub', seat: 3 }, now);
  ok(r.isBot(3), 'a bot fills in');
  ok(r.join('key-levi2-0123456789', '', now) === two && !r.isBot(3) && r.s.people[two].name === 'levi 2', 'they get their seat back');
  r.handle(two, { t: 'leave' }, now);
  ok(r.isBot(3) && r.s.seats[3].bot, 'leaving hands the cards to a bot');

  // The host's job passes on after a minute.
  r.gone(amos, now);
  ok(!r.checkHost(now + 30e3) && r.stateFor(ruth).you.host === false, 'a short drop keeps the host');
  ok(r.wakeAt() !== null && r.checkHost(now + 61e3) && r.stateFor(ruth).you.host, 'then someone at the table takes over');
}

// Looking at the last hand stops the table until it is put back.
{
  const [r, [amos, ruth]] = room({ redeal: { on: false } });
  r.handle(amos, { t: 'start' }, now);
  refuse(() => r.handle(amos, { t: 'peek', on: true }, now), /no last hand/);
  const step = () => { const s = r.s.g.turn; if (s === null) [amos, ruth].forEach(id => r.handle(id, { t: 'move', move: { type: 'nextRound' } }, now)); else if (r.isBot(s)) { now = r.s.nextAt; r.tick(now); } else r.handle(r.s.seats[s].id, { t: 'move', move: E.bot(E.view(r.s.g, s), 3) }, now); };
  while (!(r.s.g.phase === 'play' && r.s.g.tricks.length === 2 && !r.s.g.trick.length)) step();
  r.handle(ruth, { t: 'peek', on: true, at: 0 }, now);
  ok(r.stateFor(amos).peek.at === 0 && r.stateFor(amos).peek.by === 1, 'everyone sees it');
  ok(r.s.nextAt === null && !r.tick(now + 1e6), 'bots wait');
  if (!r.isBot(r.s.g.turn)) refuse(() => r.handle(r.s.seats[r.s.g.turn].id, { t: 'move', move: E.bot(E.view(r.s.g, r.s.g.turn), 3) }, now), /last hand back/);
  r.handle(amos, { t: 'peek', on: false }, now);
  ok(r.s.peek === null, 'anyone can put it back');
  step();
  ok(r.s.g.trick.length === 1, 'and play goes on');

  // The next round waits for everyone who is still here.
  while (r.s.g.turn !== null) step();
  r.handle(amos, { t: 'move', move: { type: 'nextRound' } }, now);
  ok(r.s.g.round === 1 && r.stateFor(amos).room.waitingOn.join() === '1', 'waits for Ruth');
  r.gone(ruth, now);
  ok(r.s.g.phase !== 'roundOver', 'but not if she has dropped out');
}

// A table of bots plays by itself for as long as someone is watching.
{
  const r = Room.make('BCDFG', now), levi = r.join('key-levi-0123456789', 'Levi', now), key = 'key-levi-0123456789';
  r.handle(levi, { t: 'rules', rules: { target: 500 } }, now);
  for (const s of [0, 1, 2, 3]) r.handle(levi, { t: 'bot', seat: s, level: 3 }, now);
  r.handle(levi, { t: 'start' }, now);
  ok(r.s.nextAt === null, 'nobody is watching yet');
  r.handle(levi, { t: 'watch', on: true }, now);
  const step = () => { ok(r.s.nextAt !== null, 'the bots keep going'); now = r.s.nextAt; ok(r.tick(now), 'something happens'); };
  while (r.s.g.phase !== 'play') step();
  r.gone(levi, now); now = r.s.nextAt; r.tick(now);
  ok(r.s.nextAt === null, 'they wait when the last spectator leaves');
  r.join(key, '', now);
  while (r.s.g.phase !== 'gameOver') { if (r.s.g.phase === 'roundOver') ok(r.s.nextAt - now >= 10000, 'there is time to read the score'); step(); }
  ok(r.s.g.round > 1 && r.s.nextAt === null, 'the game ends, and nothing more happens');
}

const odd = cleanRules({ target: 'lots', partners: '<b>', kittySeconds: 1e9, redeal: 7, extra: 1, __proto__: { x: 1 } });
ok(odd.target === 1000 && odd.partners === 'set' && odd.kittySeconds === 7 && !('extra' in odd), 'odd rules are ignored');
console.log(`Online rooms: all ${checks} checks passed`);
