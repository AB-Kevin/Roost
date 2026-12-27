# Roost

**[Play it in your browser](https://ab-kevin.github.io/Roost/)**

A bidding card game for four, played with four colors of cards and one wild Bird. Play against computer players that range from beginner to expert, with your own house rules.

- Set partners, or call a card and find out who your partner is as you play
- House rules for the kitty, redeals, checking, shooting the moon, point spreads, a shorter deck and more
- A skill and a bidding slider for each computer player
- Your wins and losses, and after each bid you take, what your chances were
- Training mode: a tutorial, then a coach that explains every move
- Tables, card designs and colors to choose from

It's free, has no ads and collects nothing. Everything except online rooms works without a connection.

## Get it

- **In a browser:** open [ab-kevin.github.io/Roost](https://ab-kevin.github.io/Roost/).
- **Windows:** download `Roost-Setup.exe` from [Releases](../../releases/latest) and open it. If Windows says it protected your PC, choose More info, then Run anyway. It says that because the app isn't signed with a paid certificate.
- **Mac:** download `Roost.dmg` from [Releases](../../releases/latest), open it and drag Roost to Applications. The first time you open Roost, your Mac will refuse. Go to System Settings > Privacy & Security, scroll down and choose Open Anyway.
- **Android:** download `Roost.apk` from [Releases](../../releases/latest) and open it. Your phone will ask you to allow installs from your browser.
- **iPhone and iPad:** open the website in Safari, tap Share, then Add to Home Screen.

The apps tell you when a new version is out, and you can look for one yourself: tap the Roost bird in the corner, or go to Settings > About Roost. The website is always the newest version.

Games and settings are saved on your own device. In an online room, the server keeps the names people typed and the game being played, and deletes them after a day without use.

## How it's put together

| Folder | What's in it |
| --- | --- |
| `web/engine.js` | The rules and the computer players. No page code, so a game server can use it too. |
| `web/coach.js` | Turns the expert player's thinking into plain sentences for training mode. |
| `web/index.html` | The table, settings and tutorial. |
| `web/online.js` | The connection to an online room. |
| `android/` | A small Android app that shows the `web` folder. |
| `desktop/` | The Windows and Mac app, which shows the `web` folder too. |
| `server/` | Online rooms. See [server/README.md](server/README.md) to set it up. |
| `test/` | Plays thousands of rounds and checks the rules after each one. |

There's nothing to build for the website. To try it on your computer, run `npm start` and open the address it shows. For the desktop app, run `npm install` and `npm start` in the `desktop` folder. To run the tests, use `npm test`. It takes about ten minutes.

## Setting up the project on GitHub

You only need to do this once.

1. **Website:** in Settings > Pages, set the source to **GitHub Actions**. Every push to `main` then updates the site.
2. **Signing key for Android:** run `powershell -ExecutionPolicy Bypass -File scripts\make-signing-key.ps1` and follow what it says. Back up the key: phones only accept updates signed with the same one.

## Making a release

Commit your changes first, then run one of these in the project folder:

```
npm version 1.0.0     # an exact version
npm version patch     # 1.0.0 to 1.0.1, for fixes
npm version minor     # 1.0.0 to 1.1.0, for new features
```

That sets the version, tags it and pushes it. GitHub then builds the Android, Windows and Mac apps and adds them to Releases, which takes about ten minutes. If one of them fails, the others are still published. To add the missing one, open the run under Actions and choose **Re-run failed jobs**. Nothing is published to npm.

To build the apps without releasing them, open Actions > Release > Run workflow on GitHub, and download them from the finished run.

## Not connected with Hasbro

Roost is an independent project. It is not made by, endorsed by or connected with Hasbro, Inc. ROOK is a registered trademark of Hasbro, Inc.

## License

[MIT](LICENSE). The fonts, Zilla Slab and Karla, are under the SIL Open Font License; see `web/fonts`.
