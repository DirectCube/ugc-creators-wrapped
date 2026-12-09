# Discord Wrapped

A Spotify Wrapped-style year in review for a Discord channel, made for Minecraft developer and creator communities.

It reads [DiscordChatExporter](https://github.com/Tyrrrz/DiscordChatExporter) JSON exports of a channel and its threads, works out the stats, and builds a static website:

- **Channel Wrapped**: total messages, busiest month and hour, top posters, loader wars (Fabric vs NeoForge vs Paper…), most-talked Minecraft versions, tools, code blocks and crash reports, shared projects, best showcase, emoji of the year, message of the year, duos and a Hall of Fame.
- **Personal Wrapped** for every member with enough messages: their count and rank, streak, peak hour and month, dev stack, code, emoji, most-loved message, partner in crime, words of the year, an **archetype** (e.g. *Redstone Engineer*, *Phantom Magnet*, *Iron Golem*) and a summary card.
- Story-style slides (tap/click or arrow keys, hold to pause), a **Save card** button that exports each slide as a 1080×1920 PNG, **Save all cards** as a zip, shareable links, and an optional generated chiptune (off by default).

It handles big channels: exports are streamed, not loaded whole (about 200k messages builds in ~25 s with under 128 MB of heap).

## Try it with fake data

Needs Node.js 22 or newer.

```sh
npm install
npm run demo                        # generates a fake channel and builds demo/dist
npm run serve -- --dir demo/dist    # open http://localhost:4173
```

## 1. Export the channel

DiscordChatExporter needs a token. **Use a bot token.** Running it with your own user token is self-botting, which breaks Discord's Terms of Service and can get the account banned.

1. In the [Discord Developer Portal](https://discord.com/developers/applications), create an application → **Bot**. Turn on **Message Content Intent** (without it every message comes back empty). Copy the bot token and keep it secret.
2. Invite the bot to the server with **View Channels** and **Read Message History**. For private threads it also needs to be in the thread (or have Manage Threads).
3. Get [DiscordChatExporter](https://github.com/Tyrrrz/DiscordChatExporter/releases) (the CLI version).
4. Export the channel and its threads as JSON into `exports/` (turn on Developer Mode in Discord to copy the channel ID):

   ```sh
   DiscordChatExporter.Cli export -t "BOT_TOKEN" -f Json -o "exports/" \
     -c CHANNEL_ID --include-threads All \
     --after "2025-12-31" --before "2027-01-02"
   ```

   - The date range is a day wider than the year on purpose. The tool keeps only messages from `year` in your configured `timezone`.
   - `--include-threads` on `export` needs DiscordChatExporter 2.48 or newer. On older versions, list thread IDs with `channels -g SERVER_ID --include-threads all` and pass them to `-c`.
   - `--media` is optional. Without it, `npm run build` downloads just the few dozen images the Wrapped shows from Discord's CDN. Discord's attachment links expire about a day after the export, so build within a day, or add `--media --reuse-media --media-dir "exports/media"` (downloads every attachment; can be large).
   - Run `DiscordChatExporter.Cli export --help` to check the options on your version.

Every `.json` file in `exports/` (and its subfolders) is read, so you can export the channel and threads in separate runs.

## 2. Configure

Edit `wrapped.config.json`:

| Field | What it does |
| --- | --- |
| `communityName` | Shown on every slide and card. `null` uses the Discord server's name from the export. |
| `year` | Which year to wrap. |
| `timezone` | IANA zone used for hours, days and streaks, e.g. `Europe/London`, `America/New_York`. **Set this**; the default is UTC. |
| `exportsDir` / `outDir` | Where exports are read from and the site is written to. `outDir` is wiped on each build (it refuses to wipe a folder it did not create). |
| `minMessages` | Messages needed in the year for a personal Wrapped. Everyone still counts toward channel totals. |
| `includeBots` | Bots are left out unless this is `true`. |
| `excludeUserIds` | Discord user IDs to leave out completely. |
| `showcaseChannelIds` | IDs of showcase channels you also exported (threads and forum posts included). Their posts feed the showcase slides and each person's Show & tell, but don't count toward message totals, ranks or chat stats. A post is a message with media or a link, or the opening message of a thread. |
| `projects` | Your community's mod/plugin/project names to track, e.g. `["Create", "Sodium", "MyCoolMod"]`. Modrinth, CurseForge and GitHub links are detected automatically. |
| `extraTopics` | Add or remove topic keywords (see below). |
| `silenceGapMinutes` | How long the channel must be quiet before a message counts as starting a conversation. |
| `autoAdvanceSeconds` | Seconds per slide when playing. |
| `downloadMedia` | Download the images the Wrapped shows (avatars, showcase screenshots, custom emoji) from Discord's CDN into the site, so they keep working after Discord's links expire. On by default. |
| `hideSwearWords` | Family-friendly mode: keeps swear words off the word slides and drops the swear jar. Off by default. Slurs are always filtered. |
| `jokes` | Add a cheeky (sometimes crude) one-liner to the server Wrapped slides. On by default. |

After a build, the console lists frequently mentioned names that look like projects so you can add them to `projects`.

### Topics

Built-in topic lists live in `src/lib/topics.js`: loaders & platforms, tools & libraries, languages, and what got built. Each item is a case-insensitive regex. Add, change or remove items from the config:

```json
"extraTopics": {
  "platforms": { "Sponge": null },
  "tools": { "Jade": "\\bjade\\b", "Mod Menu": "\\bmod ?menu\\b" },
  "Servers we play on": { "Hypixel": "\\bhypixel\\b" }
}
```

`null` removes a built-in item. A key that isn't an existing topic id (`platforms`, `tools`, `languages`, `content`) creates a new topic.

## 3. Build and preview

```sh
npm run build
npm run serve       # http://localhost:4173
```

Personal Wrapped links look like `/#/u/<discord user id>`. Add `/<n>` to open a specific slide, e.g. `/#/channel/5`.

## 4. Publish on GitHub Pages

1. Make a GitHub repo and push this project. `exports/` is git-ignored: the raw messages never get uploaded.
2. In the repo: **Settings → Pages → Source: GitHub Actions**.
3. Run `npm run build`, commit the `dist/` folder and push to `main`. The workflow in `.github/workflows/pages.yml` publishes it.
4. Post `https://<you>.github.io/<repo>/` in the channel. Members find themselves with the search box, or you can DM them their `#/u/<id>` link.

To update it later, re-export, rebuild, commit `dist/` again.

## Privacy

The published site is public to anyone with the link (pages are marked `noindex`, so search engines shouldn't list them). It contains names, avatars, stats and a few quoted messages (first message, most-reacted messages, showcases). It never contains the full chat log. Worth a heads-up in the channel before you post it, and anyone who asks to be left out can go in `excludeUserIds`.

## How the awards work

Each member gets the archetype they stand out most in compared with everyone else, as long as they clear its minimum. Rules are in `src/lib/awards.js`:

| Archetype | Based on |
| --- | --- |
| Phantom Magnet | share of messages from midnight to 5 AM |
| Sunrise Miner | share of messages from 5 to 9 AM |
| Weekend Builder | share of messages on weekends |
| Redstone Engineer | code blocks per message |
| Crash Report Collector | crash reports and stack traces posted |
| Item Frame Curator | screenshots and clips per message |
| Village Librarian | links per message |
| Iron Golem | replies to other people's questions |
| XP Farmer | reactions received per message |
| Book & Quill Author | average message length |
| Speedrunner | many short messages per active day |
| Always-Loaded Chunk | longest daily streak |
| Pathfinder | conversations and threads started |
| Curious Fox | questions asked |
| Mixin Wizard | mentions of mixins |
| Version Hopper | number of different Minecraft versions discussed |
| The Allay | emoji used per message |
| Trusty Villager | fallback when nothing else fits |

## Project layout

```
src/cli/build.js       build the site from exports
src/cli/demo.js        generate fake exports and build them
src/cli/serve.js       local preview server
src/lib/analyze.js     all the stats
src/lib/awards.js      archetypes
src/lib/topics.js      Minecraft topics and version detection
src/lib/text.js        code blocks, links, emoji, crash logs, words
web/                   the site (plain JS modules, no build step)
test/                  npm test
```
