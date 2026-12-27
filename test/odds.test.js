// The chances shown after a round and to spectators: they always finish, follow the rules, and make sense.
const E = require('../web/engine.js'), assert = require('node:assert/strict');
const run = (f, n) => { while (f.runs < n) f(); return f.made / n; };
let n = 0, said = 0, happened = 0, shown = 0;
for (const cfg of [{}, { partners: 'call' }, { moon: 'after', shortDeck: true, kittyTo: 'last' }, { partners: 'call', moon: 'after', lastHand: 0, birdRank: 'high' }]) for (let i = 0; i < 24; i++) {
  let g = E.newGame({ ...cfg, redeal: { on: false } }, i % 4), first;
  while (g.phase === 'bid') { first = g.hands.map(h => h.slice()); g = E.act(g, g.turn, i % 6 === 5 ? { type: 'moon' } : E.bot(E.view(g, g.turn), 4)); }
  if (g.turn === null) continue;
  const b = g.high.seat;
  if (cfg.moon === 'after' && i % 6 === 4) g = E.act(g, b, { type: 'moon' });
  while (g.phase !== 'play') { run(E.liveOdds(g), 1); g = E.act(g, g.turn, E.bot(E.view(g, g.turn), 3)); }
  const base = { cfg: g.cfg, amount: g.high.amount, moon: g.moon }, before = run(E.handOdds({ ...base, hand: first[b], before: true }), 12);
  run(E.handOdds({ ...base, hand: g.hands[b], discards: g.discards, trump: g.trump, called: g.called }), 12);
  assert.ok(before >= 0 && before <= 1);
  const live = run(E.liveOdds(g), 12);
  let sure = null;
  while (g.turn !== null) { const s = E.settled(g); if (sure !== null) assert.equal(s, sure); sure = s; if (s !== null && !shown++) assert.equal(run(E.liveOdds(g), 3), s ? 1 : 0); g = E.act(g, g.turn, E.bot(E.view(g, g.turn), 4)); }
  if (sure !== null) assert.equal(g.result.made, sure);
  n++; said += live; happened += g.result.made;
}
console.log(`Chances: ${n} rounds, said ${Math.round(100 * said / n)}%, made ${Math.round(100 * happened / n)}%`);
assert.ok(Math.abs(said - happened) / n < .2);
