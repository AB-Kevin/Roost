// The bid winner leads a low trump, and the next player holds the 14 and one low trump. Played low, the 14
// usually falls to the 1 on the next trump lead. Bots should see that, unless the bidder is known to lead the 1.
const E = require('../web/engine.js'), assert = require('node:assert/strict');
const N = +process.argv[2] || 150;
function spot() {
  for (;;) {
    let g = E.newGame({ partners: 'set', redeal: { on: false }, moon: 'off', check: 'off', partnerTrump: false }, 3);
    if (!E.COLORS.some(c => g.hands[1].includes(c + '14'))) continue;
    while (g.phase === 'bid') g = E.act(g, g.turn, E.bot(E.view(g, g.turn), 3));
    if (g.phase !== 'kitty' || g.high.seat !== 0) continue;
    g = E.act(g, 0, E.bot(E.view(g, 0), 3));
    const T = g.trump, trumps = s => g.hands[s].filter(c => E.suit(c, T) === T), low = c => !E.points(c) && E.rank(c, g.cfg) < 9.5;
    const mine = trumps(1), lead = trumps(0).find(low);
    if (lead && mine.length === 2 && mine.includes(T + '14') && mine.some(low)) return E.act(g, 0, { type: 'play', card: lead });
  }
}
const rate = { new: 0, sly: 0, open: 0 };
for (let i = 0; i < N; i++) {
  const g = spot();
  for (const [who, sly] of [['new', null], ['sly', [[0, 6], [0, 0], [0, 0], [0, 0]]], ['open', [[15, 0], [0, 0], [0, 0], [0, 0]]]]) rate[who] += E.bot(E.view({ ...g, sly }, 1), 4).card === g.trump + '14';
}
for (const k in rate) rate[k] = Math.round(100 * rate[k] / N);
console.log(`Plays the 14 on a low trump lead: ${rate.new}% against someone new, ${rate.sly}% against someone who holds the 1 back, ${rate.open}% against someone who always leads it`);
assert.ok(rate.new > 38 && rate.sly > rate.new - 5 && rate.open < rate.new - 8);
