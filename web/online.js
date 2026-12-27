/* The connection to an online room. The page draws the table; this file only talks to the server
   and turns what it sends around, so that each player sees themselves at the bottom of the table. */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.RoostOnline = make(); })(typeof self !== 'undefined' ? self : this, function () {
  const PROTOCOL = 1;                                     // must match server/src/room.js

  // The game as seen from one seat, with that seat as number 0. Hidden cards become nulls, so hands still have a size.
  function turnTable(v, seat) {
    const to = i => i === null || i === undefined ? i : (i - seat + 4) % 4, back = i => (i + seat) % 4, odd = seat % 2 === 1;
    const spin = a => a && [0, 1, 2, 3].map(i => a[back(i)]), seats = a => a && a.map(x => ({ ...x, seat: to(x.seat) }));
    const four = v.scores.length === 4, scores = a => !a ? a : four ? spin(a) : odd ? [a[1], a[0]] : a.slice(), side = t => four ? to(t) : odd ? 1 - t : t;
    // In call partner, the bidder is always on side 0 of what was taken, wherever they sit.
    const result = r => r && { ...r, bidder: to(r.bidder), ...('partner' in r ? { partner: to(r.partner) } : {}), change: scores(r.change), got: four ? r.got : scores(r.got), ...(r.scores ? { scores: scores(r.scores) } : {}) };
    const g = {
      ...v, dealer: to(v.dealer), turn: to(v.turn), sits: to(v.sits), high: v.high && { ...v.high, seat: to(v.high.seat) },
      hands: spin(v.hands.map((h, i) => h || Array(v.counts[i]).fill(null))), passed: spin(v.passed), checked: spin(v.checked), bids: seats(v.bids), trick: seats(v.trick),
      tricks: v.tricks.map(k => ({ ...k, winner: to(k.winner), plays: seats(k.plays) })), scores: scores(v.scores), history: v.history.map(result), result: result(v.result)
    };
    delete g.counts; delete g.me;
    if (v.me !== undefined) g.me = to(v.me);
    if (v.claim) g.claim = { ...v.claim, seat: to(v.claim.seat), hands: spin(v.claim.hands) };
    if (v.thrown) g.thrown = { ...v.thrown, seat: to(v.thrown.seat) };
    if (v.winner !== undefined && v.winner !== null) g.winner = side(v.winner);
    if (v.winners) g.winners = v.winners.map(side);
    return g;
  }

  /* Keeps one connection to a room, and quietly reconnects if it drops.
     on.state(message), on.refused(why), on.ended(why), on.link('open' or 'lost') */
  class Connection {
    constructor(server, code, key, name, on) {
      Object.assign(this, { url: `${server.replace(/^http/, 'ws')}/rooms/${code}`, key, name, on, tries: 0, over: false });
      this.wake = () => { if (document.visibilityState === 'visible') this.check(); };
      document.addEventListener('visibilitychange', this.wake); addEventListener('online', this.wake);
      this.open();
    }
    open() {
      clearTimeout(this.again);
      const ws = this.ws = new WebSocket(this.url), mine = f => e => { if (this.ws === ws && !this.over) f(e); };
      this.slow = setTimeout(mine(() => { ws.close(); this.dropped(ws); }), 12000);
      ws.onopen = mine(() => ws.send(JSON.stringify({ t: 'hello', protocol: PROTOCOL, key: this.key, name: this.name })));
      ws.onmessage = mine(e => {
        clearTimeout(this.quiet);
        if (e.data === 'pong') return;
        let m; try { m = JSON.parse(e.data); } catch { return; }
        if (m.t === 'state') { clearTimeout(this.slow); if (!this.up) { this.up = true; this.tries = 0; this.on.link('open'); this.beat = setInterval(() => this.check(), 30000); } this.on.state(m); }
        else if (m.t === 'no') this.on.refused(m.why);
        else if (m.t === 'bye') { this.stop(); this.on.ended(m.why); }
      });
      ws.onclose = mine(() => this.dropped(ws));
    }
    // Phones can leave a dead connection looking open, so ask for an answer.
    check() {
      if (this.over) return;
      if (this.ws.readyState > 1) { this.open(); return; }
      if (this.ws.readyState !== 1 || !this.up) return;
      const ws = this.ws;
      ws.send('ping'); clearTimeout(this.quiet);
      this.quiet = setTimeout(() => { if (this.ws === ws && !this.over) { ws.close(); this.dropped(ws); } }, 8000);
    }
    dropped(ws) {
      if (this.ws !== ws || this.over) return;
      this.ws = { readyState: 3 }; this.up = false; clearInterval(this.beat); clearTimeout(this.slow); clearTimeout(this.quiet);
      this.on.link('lost');
      this.again = setTimeout(() => this.open(), Math.min(15000, 700 * 2 ** this.tries++));
    }
    // False if there is no connection to send it on.
    send(m) { if (!this.up || this.ws.readyState !== 1) return false; this.ws.send(JSON.stringify(m)); return true; }
    stop() {
      this.over = true; this.up = false;
      for (const t of [this.again, this.slow, this.quiet]) clearTimeout(t);
      clearInterval(this.beat);
      document.removeEventListener('visibilitychange', this.wake); removeEventListener('online', this.wake);
      const ws = this.ws; setTimeout(() => { try { ws.close(); } catch {} }, 300);
    }
  }

  async function makeRoom(server) {
    const r = await fetch(`${server}/rooms`, { method: 'POST' });
    if (!r.ok) throw new Error('No room');
    return (await r.json()).code;
  }
  return { turnTable, Connection, makeRoom };
});
