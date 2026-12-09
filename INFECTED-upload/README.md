# INFECTED — one of your friends is the zombie

Browser multiplayer zombie-infection game. React + TypeScript + Vite + React Three Fiber client, Node + Express + Socket.IO authoritative server.

## Run
```
./scripts/dev.sh          # server :3001 + client :5173 (uses .node/ portable Node if present)
npm test                  # boots a real server, plays 3 rounds with 3 socket clients
npm run build && npm start   # production: server also serves dist/ on :3001 (GAME_PORT to change)
```
Open http://localhost:5173. To test as several players in one browser, add `?fresh` to each tab's URL (own identity per tab). Friends on your network can join via the invite link (use your LAN IP).

## Layout
- `shared/` — config (all balancing values), protocol types, map data + collision, A* nav. Used by both sides.
- `server/src/` — `rooms/`, `matchmaking/`, `players/`, `game/` (Match simulation, bots), `infection/`, `missions/`, `validation/`, `socket/`, `database/`.
- `client/src/` — `pages/`, `components/` (HUD, chat, results, mobile), `game/` (world, input, net state), `characters/`, `environment/`, `missions/`, `audio/`, `multiplayer/`, `store/`.

## Notes
- Server decides infections, objective progress, item/ability use, escapes and victory. Clients send intents + positions; movement is speed-checked and collision-resolved server-side.
- The initial zombie's role is never sent to survivors until their first infection.
- Progression is stored in `data/profiles.json` behind a `ProfileStore` interface — swap in a Supabase/PostgreSQL adapter by implementing `get`/`save`.
- Characters and buildings are procedural placeholders; replace the meshes in `characters/Character.tsx` / `environment/Town.tsx` with GLB models.

## Proximity voice chat
- Click **🔇 Voice OFF** (lobby or in-game, bottom right) and allow the microphone. Default is push-to-talk (hold **V**); switch to open mic in Settings.
- Peer-to-peer WebRTC audio; the server only relays connection setup between voice members of the same room.
- In a match you hear players within ~20 m, positioned in 3D. Lobby, results and emergency meetings are full volume for everyone. Zombies hear each other anywhere (team radio). Escaped players only hear each other.
- Works on a LAN and most home networks using public STUN. Players behind strict/corporate NATs need a TURN server (e.g. Twilio, Metered or self-hosted coturn) — add it to `ICE` in `client/src/voice/voice.ts`.
- Limitation: audio is streamed to every voice member in the room and muted by distance on the listener's side, so a modified client could hear far-away players.
- Browsers only allow the microphone on https or localhost; for friends on your LAN, serve over https.

## Deploying (Vercel + Render)
Vercel only hosts static sites and short serverless functions, so it can't run the always-on Socket.IO game server. Split it:
1. **Game server on Render** (free): New → Blueprint → pick this repo (uses `render.yaml`). Note the URL, e.g. `https://infected-server.onrender.com`.
2. **Frontend on Vercel**: import the repo (uses `vercel.json`), add the environment variable `VITE_SERVER_URL` = the Render URL, deploy.
Alternatively, skip Vercel and open the Render URL directly — the server also serves the built game.
Note: Render's free tier sleeps after ~15 min idle; the first visit then takes ~30–60 s to wake. Progress in `data/profiles.json` resets on redeploy until a database is added.
