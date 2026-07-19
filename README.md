# vite-chat

Realtime chat with rooms, presence, and file sharing — Vue 3 + Socket.IO, typed end to end.

[![CI](https://github.com/jeeanribeiro/vite-chat/actions/workflows/ci.yml/badge.svg)](https://github.com/jeeanribeiro/vite-chat/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

![Two browsers chatting through vite-chat — light and dark theme side by side](docs/assets/screenshot.png)

One Node process serves the whole thing: the built Vue SPA, the REST upload
endpoint, and the Socket.IO websocket all share a single origin. Every socket
event is validated with [Zod](https://zod.dev) on the way in and typed with
shared TypeScript contracts on both sides of the wire.

## Features

- **Rooms with shareable invite links** — readable codes like `swift-otter-3f9c`; send someone the URL and they land in your room
- **Presence roster** with live join/leave toasts
- **Typing indicators** with server-side expiry (no stuck "is typing…")
- **Message history for late joiners** — per-room in-memory ring buffer (200 messages)
- **File & image sharing done right** — uploads go over HTTP with a 5 MB cap and are shared by URL; images preview inline
- **Emoji reactions** on hover, toggled live for everyone
- **Message grouping** with timestamps and day separators
- **Smart autoscroll** — follows the conversation at the bottom, otherwise shows a "new messages" pill
- **Generated avatars** — deterministic DiceBear avatars from your name, rendered locally (no third-party image hosting)
- **Dark mode** and a mobile-first responsive layout
- **Abuse resistance** — Zod validation on every inbound event, per-socket token-bucket rate limiting, message sanitization

## Quickstart

Requires Node ≥ 24 and [pnpm](https://pnpm.io).

```sh
git clone https://github.com/jeeanribeiro/vite-chat.git
cd vite-chat
pnpm install
pnpm build
pnpm start        # http://localhost:8080
```

Open two browser windows, join the same room, and chat with yourself.

For development (Vite dev server with HMR on :5173, proxying API + websocket
to the Node server on :8080):

```sh
pnpm dev
```

## Architecture

```mermaid
flowchart LR
    subgraph Browser
        SPA["Vue 3 SPA<br/>Pinia store owns the socket lifecycle"]
    end
    subgraph Node["Node server (one origin, one process)"]
        EX["Express 5<br/>serves SPA + /api/uploads"]
        IO["Socket.IO 4<br/>rooms · presence · typing · reactions"]
        RB[("Ring buffer<br/>history per room")]
        UP[("Upload store<br/>5 MB cap, byte budget")]
    end
    SPA -- "HTTP: SPA assets, uploads" --> EX
    SPA <-- "websocket (typed events)" --> IO
    EX --> UP
    IO --> RB
    subgraph Shared["@vite-chat/shared"]
        ZD["Zod schemas +<br/>typed event contracts"]
    end
    ZD -.-> SPA
    ZD -.-> IO
```

- **`shared/`** defines a Zod schema and a TypeScript event map for every
  socket event. Both sides compile against the same contracts via Socket.IO's
  typed-events generics, so a payload change that breaks the client fails the
  build instead of failing at runtime.
- **`server/`** validates every inbound event against those schemas, rate
  limits per socket (token bucket), sanitizes text, and keeps all room state
  in memory. History is a fixed-size ring buffer per room; swapping in
  persistence (e.g. SQLite + [Drizzle](https://orm.drizzle.team)) only means
  replacing the `RoomManager`/`UploadStore` classes — the socket layer is
  storage-agnostic.
- **`web/`** is a Vue 3.5 `script setup` SPA. The socket's entire lifecycle
  lives in one Pinia store: `join()` connects, `leave()` disconnects, and the
  chat page tears the socket down on unmount, so connections can never leak.

### Why the old Vercel demo could never work

Earlier versions of this repo ran the Socket.IO server _inside
`vite.config.ts`_ as a dev-server plugin. That worked great locally — and
could never work in production: `vite build` outputs static files, so the
Vercel deployment shipped a SPA with **no server at all**. The page rendered,
the websocket had nothing to connect to, and chat silently failed.

The fix is architectural, not cosmetic: the chat now lives in a real Node
service that serves the built SPA and the websocket from the same origin.
Anything that can run a Node process (Fly.io, Render, Railway, a VPS, Docker
anywhere) can host it — see [Deploy](#deploy). A static host by definition
cannot.

## Socket contract

Every inbound event is Zod-validated; every event in both directions is typed
in [`shared/src/events.ts`](shared/src/events.ts).

| Direction       | Event                 | Payload                                |
| --------------- | --------------------- | -------------------------------------- |
| client → server | `room:join`           | `{ roomId, name }` → ack with snapshot |
| client → server | `message:send`        | `{ text?, attachment? }` → ack         |
| client → server | `message:react`       | `{ messageId, emoji }`                 |
| client → server | `typing:start/stop`   | —                                      |
| server → client | `message:new`         | full message                           |
| server → client | `message:reaction`    | `{ messageId, emoji, userIds }`        |
| server → client | `presence:join/leave` | user / `{ userId, name }`              |
| server → client | `typing:update`       | `{ users }`                            |

Files never travel over the websocket: clients `POST /api/uploads`
(multipart, 5 MB cap, enforced server-side), get back a URL, and share that.
The upload store keeps a total byte budget and evicts oldest-first.

## Development

```sh
pnpm dev          # server (tsx watch, :8080) + web (Vite HMR, :5173)
pnpm lint         # ESLint 10 flat config
pnpm typecheck    # tsc + vue-tsc, strict everywhere
pnpm test         # Vitest unit tests (rooms, ring buffer, rate limiter, uploads…)
pnpm build        # server bundle (tsup) + SPA (vite build)
pnpm e2e          # Playwright: two browser contexts chatting (build first)
pnpm screenshot   # regenerate the README screenshot (build first)
```

Layout:

```
shared/   Zod schemas + typed socket event contracts
server/   Express 5 + Socket.IO 4, serves the SPA and websocket together
web/      Vue 3.5 + Vite 8 + Pinia + Tailwind 4 client
e2e/      Playwright scenario: two real browsers talking to each other
```

The e2e suite is the showcase: it spins up **two isolated browser contexts**
that join the same room and asserts message delivery, typing indicators,
presence updates, reactions, late-joiner history, and inline image sharing —
against the real server. CI uploads the videos as artifacts.

## Deploy

The app is one container: build the SPA + server, run the Node process,
done. Room history and uploads are in-memory by design (a chat room is
ephemeral); use a single instance, or add sticky sessions + a Socket.IO
adapter if you scale out.

**Docker**

```sh
docker build -t vite-chat .
docker run -p 8080:8080 vite-chat
```

**Fly.io** — `fly launch --no-deploy` picks up [`fly.toml`](fly.toml), then `fly deploy`.

**Render** — create a Blueprint from this repo; [`render.yaml`](render.yaml) configures a free-plan web service with health checks.

There is intentionally no Vercel/Netlify config: this app needs a long-lived
websocket server (see [the architecture story](#why-the-old-vercel-demo-could-never-work)).

## Roadmap

- [ ] Optional persistence: SQLite + Drizzle behind the `RoomManager` interface
- [ ] Redis adapter + sticky sessions for multi-instance deployments
- [ ] Direct messages and unread counts
- [ ] Link previews

## Contributing

Issues and PRs are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE) © Jean Ribeiro
