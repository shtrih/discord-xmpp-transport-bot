# AGENTS.md

Bridge bot (Node.js, CommonJS, no build step) relaying messages between Discord channels and Jabber/XMPP MUC conferences. One process can link many rooms via `roomList` in config. No tests exist (`npm test` exits with an error).

## Commands

- `npm run lint` — ESLint (the only automated check; run it after edits)
- `npm start` — production run (`NODE_ENV=production`, Unix shell)
- `npm run start-win` — Windows variant (`set DEBUG=...`); `npm run start-debug` — development
- `npm run deploy-commands` — registers slash commands via Discord REST API (needs `applicationId` in config; slash commands do not appear until this is run)
- Docker: `docker compose up --build` (prod) / with `-f docker-compose.dev.yml` (dev)

## Layout

- `app.js` — entry point; instantiates `App()`, wires all Discord↔XMPP event handlers, implements the legacy `!`-prefix commands (`ping`, `users`, `rooms`, `say`, `ignore`/`unignore`) in the `MessageCreate` handler
- `discord/RemDiscord.js` — discord.js v14 client wrapper: `send`, `sendDM`, `sendAs` (webhooks so jabber nicks appear as users), `fixMessage` (mention escaping), `editChannel` topic, slash-command loading from `discord/commands/`
- `discord/commands/` — one file per slash command exporting `{ data: SlashCommandBuilder, execute }`; auto-loaded by `RemDiscord.loadCommands()`
- `discord/deploy-commands.js` — pushes command JSON to Discord
- `lib/RamXmpp.js` — `node-xmpp-client` wrapper (EventEmitter). Parses stanzas and emits domain events: `message:groupchat`, `message:groupchat:subject`, `message:chat`, `message:captcha`, `presence:connect|disconnect|rename`, `presence:disconnect:kick|ban`, `stanza:error`, `iq`
- `lib/Configuration.js` — loads `<config>/<NODE_ENV>.json5` (default `development`), merges defaults, builds `roomByJid`/`roomByChannel` Maps, exports `SYNC` (`both` / `to_jabber` / `to_discord`)
- `config/development.json5` — real config (gitignored; copy from `.sample`)

## Rules & conventions

- ESLint config in `.eslintrc.json`: 4-space indent, single quotes, semicolons always, Stroustrup brace style (`}\nelse`), trailing commas on multiline, `prefer-const`, `no-var`, `max-nested-callbacks: 4`, `no-console` (warn). `npm run lint` must pass.
- Logging: never `console.log` (except `deploy-commands.js`) — use the `debug` package with namespaces `info`, `debug:app|jabber|discord`, `error:app|jabber|discord`.
- CommonJS `require` only; target Node ≥ 16.9 (discord.js v14 requires it — do not add ESM or newer syntax than ECMAScript 2021).
- Messages crossing the bridge get nickname masking (`fromNickMask`), markdown escaping (`escapeMarkdown` / `escapeStringTemplate` in app.js), and direction filtering via per-room `sync`.

## Gotchas

- Config is JSON5 (`json5/lib/register` require hook) — comments are legal; the file is chosen by `NODE_ENV`, not `--config` flag.
- Loop prevention: Discord `MessageCreate` skips webhooks (`message.webhookID`) and the bot's own messages — keep this when touching the relay path, and `message:groupchat` skips stanzas from the bot's own MUC nick.
- XMPP keeps itself alive by re-joining every conference on an interval (`jabber.reconnectIntervalSec`); XMPP startup is gated on discord.js `ClientReady` and happens exactly once (`jabberInitiated` flag).
- `RemDiscord.send()` throws synchronously inside a promise executor when the channel is unknown — call sites rely on `.catch(LogError)`.
- Env: `DEBUG` namespace filter controls verbosity (auto-defaults to `*,-debug:*,-xmpp:*` if unset).
