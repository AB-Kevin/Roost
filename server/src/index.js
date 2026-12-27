/* The Cloudflare side: makes rooms, connects people to them, and wakes a room when a bot's turn comes.
   Rooms sleep between moves, which is what keeps this free. */
import { DurableObject } from 'cloudflare:workers';
import { PROTOCOL, Room } from './room.js';

const SILENT = 75e3, LOOK = 60e3;            // apps say something every 30 seconds, so longer silence means they are gone
const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';       // no vowels, so codes never spell anything
const HOMES = [/^https:\/\/ab-kevin\.github\.io$/, /^https:\/\/appassets\.androidplatform\.net$/, /^roost:\/\/game$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/];
const known = request => HOMES.some(h => h.test(request.headers.get('Origin') || ''));

export default {
  async fetch(request, env) {
    const url = new URL(request.url), origin = request.headers.get('Origin') || '';
    if (url.pathname === '/') return new Response('The Roost game server is running.');
    if (!known(request)) return new Response('Not allowed', { status: 403 });
    const cors = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST', Vary: 'Origin' };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });

    if (url.pathname === '/rooms' && request.method === 'POST') {
      for (let i = 0; i < 5; i++) {
        const code = [...crypto.getRandomValues(new Uint32Array(5))].map(x => LETTERS[x % LETTERS.length]).join('');
        if (await env.ROOMS.getByName(code).open(code)) return Response.json({ code }, { headers: cors });
      }
      return new Response('Try again', { status: 503, headers: cors });
    }
    const code = /^\/rooms\/([A-Z]{5})$/.exec(url.pathname)?.[1];
    if (code && request.headers.get('Upgrade') === 'websocket') return env.ROOMS.getByName(code).fetch(request);
    return new Response('Not found', { status: 404, headers: cors });
  }
};

export class RoomServer extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.room = null;
    ctx.blockConcurrencyWhile(async () => { const s = await ctx.storage.get('room'); if (s) this.room = new Room(s); });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  // Claims a code for a new room. False if it is already in use.
  async open(code) {
    if (this.room) return false;
    this.room = Room.make(code, Date.now());
    await this.save();
    return true;
  }

  async fetch() {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    if (!this.room) { server.send(JSON.stringify({ t: 'bye', why: 'There is no room with that code. It may have closed.' })); server.close(4004, 'No such room'); }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, data) {
    if (typeof data !== 'string' || data.length > 4000 || !this.room) return;
    let msg; try { msg = JSON.parse(data); } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    const now = Date.now(), who = ws.deserializeAttachment();
    try {
      if (msg.t === 'hello') {
        if (msg.protocol !== PROTOCOL) { ws.send(JSON.stringify({ t: 'bye', why: msg.protocol < PROTOCOL ? 'Update Roost to join this room.' : 'The game server is being updated. Try again in a few minutes.' })); ws.close(4001, 'Version'); return; }
        if (typeof msg.key !== 'string' || !/^[a-z0-9-]{16,64}$/i.test(msg.key)) return;
        const id = this.room.join(msg.key, msg.name, now);
        // One connection each: a newer one takes over.
        for (const old of this.ctx.getWebSockets()) if (old !== ws && old.deserializeAttachment()?.id === id) { old.serializeAttachment(null); old.send(JSON.stringify({ t: 'bye', why: 'You opened this room somewhere else.' })); old.close(4002, 'Moved'); }
        ws.serializeAttachment({ id, at: now });
        await this.saveAndTell();
        return;
      }
      if (!who) return;
      const tell = this.room.handle(who.id, msg, now);
      if (msg.t === 'leave') { ws.serializeAttachment(null); ws.close(1000, 'Left'); }
      if (tell) await this.saveAndTell(); else await this.save();
    } catch (e) {
      ws.send(JSON.stringify({ t: 'no', why: String(e?.message || 'That didn’t work') }));
    }
  }
  async webSocketClose(ws) { await this.lost(ws); }
  async webSocketError(ws) { await this.lost(ws); }
  async lost(ws) {
    const who = ws.deserializeAttachment();
    if (!who || !this.room) return;                      // already dealt with
    if (this.ctx.getWebSockets().some(x => x !== ws && x.deserializeAttachment()?.id === who.id)) return;
    ws.serializeAttachment(null);
    this.room.gone(who.id, Date.now());
    await this.saveAndTell();
  }

  async alarm() {
    if (!this.room) return;
    const now = Date.now();
    if (now >= this.room.expiresAt() && !this.ctx.getWebSockets().length) { this.room = null; await this.ctx.storage.deleteAll(); return; }
    this.alarmAt = null;
    // A phone that loses its signal can't say goodbye, so look for connections that have gone quiet.
    let quiet = false;
    for (const ws of this.ctx.getWebSockets()) {
      const who = ws.deserializeAttachment(), heard = Math.max(who?.at || 0, this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() || 0);
      if (!who || now - heard < SILENT) continue;
      ws.serializeAttachment(null); this.room.gone(who.id, now); quiet = true;
      try { ws.close(4003, 'Silent'); } catch { /* already closed */ }
    }
    const host = this.room.checkHost(now), bot = this.room.tick(now);
    if (host || bot || quiet) await this.saveAndTell(); else await this.save();
  }

  async save() {
    await this.ctx.storage.put('room', this.room.s);
    // With nothing to wait for, any alarm already set will do: it will look again when it goes off.
    const now = Date.now(), here = this.ctx.getWebSockets().some(ws => ws.deserializeAttachment());
    const wake = this.room.wakeAt() ?? (here ? now + LOOK : null);
    if (this.alarmAt > now && this.alarmAt <= (wake ?? Infinity) && this.room.s.nextAt === null) return;
    const at = wake ?? Math.max(this.room.expiresAt(), now + 36e5);
    if (at !== this.alarmAt) { this.alarmAt = at; await this.ctx.storage.setAlarm(at); }
  }
  async saveAndTell() {
    await this.save();
    for (const ws of this.ctx.getWebSockets()) {
      const who = ws.deserializeAttachment();
      if (who && this.room.s.people[who.id]) try { ws.send(JSON.stringify(this.room.stateFor(who.id))); } catch { /* closing */ }
    }
  }
}
