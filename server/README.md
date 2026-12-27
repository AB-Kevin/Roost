# The online rooms

A small server that runs on [Cloudflare Workers](https://workers.cloudflare.com). It keeps each room's game, sends each player only the cards they may see, and plays the computer players' turns. The free plan is enough for friends and family. If a day's free allowance runs out, online play stops until the next day; Cloudflare doesn't charge you.

## Setting it up

You need a free Cloudflare account, with no payment card, and [Node.js](https://nodejs.org) 22 or newer.

1. In this `server` folder, run:

   ```
   npm install
   npx wrangler login
   npx wrangler deploy
   ```

   The first command that needs it opens your browser to sign in. The first deploy may ask you to pick a name for your `workers.dev` address.
2. It prints an address such as `https://roost.your-name.workers.dev`. Open it. It should say that the server is running.
3. Put that address in `web/server.js`, between the two quote marks, then commit and push. An **Online** button appears on the website. The apps get it with their next release.

If your website is somewhere other than `ab-kevin.github.io`, change the list called `HOMES` in `src/index.js`. Only pages on that list may use the server.

## Changing it

- `src/room.js` holds everything about a room and knows nothing about Cloudflare. `npm test` checks it.
- `src/index.js` connects it to the network.
- `npm run dev` runs it on your own computer.
- The server uses the rules in `web/engine.js`, so run `npx wrangler deploy` again whenever that file changes.
- If older apps would no longer understand the server, raise `PROTOCOL` in both `src/room.js` and `web/online.js`. Older apps are then asked to update.
