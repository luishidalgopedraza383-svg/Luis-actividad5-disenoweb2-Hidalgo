# Contributing

Thanks for taking an interest in vite-chat!

## Setup

```sh
pnpm install
pnpm dev        # server on :8080, web with HMR on :5173
```

Node ≥ 24 and pnpm are required.

## Before you open a PR

Run the full local pipeline — it is exactly what CI runs:

```sh
pnpm lint && pnpm typecheck && pnpm test && pnpm build
pnpm e2e   # needs the build; runs two browsers against the real server
```

## Guidelines

- Every new socket event needs three things: a Zod schema in `shared/`, an
  entry in the typed event maps, and validation in the server handler.
- Keep server logic testable: room/history/rate-limit behavior lives in plain
  classes with unit tests, not inside socket handlers.
- UI changes should work in both themes and on mobile widths.
- Use conventional commit messages (`feat:`, `fix:`, `docs:`, …).

## Reporting bugs

Open an issue with reproduction steps. For anything security-sensitive
(bypassing the upload cap, injection through messages, etc.), please email
contact@jeanribeiro.dev instead of filing a public issue.
