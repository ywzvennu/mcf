# MCF — Modular Chess Frontend

MCF is a TypeScript web client for the [MCS](https://github.com/ywzvennu/mcs) chess server. It provides the browser-side interface for connecting to, viewing, and playing chess games managed by MCS.

> Most features are actively in development. The current codebase is a scaffold; gameplay UI is not yet complete.

## Stack

| Tool                                                  | Role                   |
| ----------------------------------------------------- | ---------------------- |
| [Vite](https://vite.dev/)                             | Dev server and bundler |
| [React 19](https://react.dev/)                        | UI framework           |
| [TypeScript](https://www.typescriptlang.org/)         | Language               |
| [oxlint](https://oxc.rs/docs/guide/usage/linter.html) | Linter                 |
| [Prettier](https://prettier.io/)                      | Formatter              |
| [Vitest](https://vitest.dev/)                         | Test runner            |

## Prerequisites

- Node.js >= 20 (see `.nvmrc`)
- A running MCS server (see [MCS repo](https://github.com/ywzvennu/mcs))

## Development

```sh
npm ci           # install dependencies
npm run dev      # start the dev server at http://localhost:5173
```

## Commands

| Command                | Description                                          |
| ---------------------- | ---------------------------------------------------- |
| `npm run dev`          | Start Vite dev server with hot module reload         |
| `npm run build`        | Type-check and produce a production build in `dist/` |
| `npm run preview`      | Serve the production build locally                   |
| `npm run lint`         | Run oxlint                                           |
| `npm run typecheck`    | Run the TypeScript compiler check                    |
| `npm test`             | Run the Vitest test suite                            |
| `npm run format`       | Format all files with Prettier                       |
| `npm run format:check` | Check formatting without writing                     |
| `npm run gen:api`      | Regenerate `src/api/schema.ts` from `openapi.json`   |
| `npm run sync:api`     | Fetch a live spec from MCS then regenerate           |

## API types

`openapi.json` at the project root is the source of truth for all server
DTOs. It is the MCS OpenAPI 3.1 spec committed directly to this repo.

`src/api/schema.ts` is generated from that spec by
[openapi-typescript](https://openapi-ts.dev/) (pinned to `7.13.0`):

```sh
npm run gen:api
```

`src/api/types.ts` re-exports every DTO as a named TypeScript alias of the
generated `components["schemas"]["..."]` types so the rest of the codebase
can import by familiar name (`GameDto`, `SeekDto`, etc.) without drifting
from the spec.

A contract-drift test (`src/api/schema.drift.test.ts`) regenerates the
schema at test time and asserts it is byte-identical to the committed file.
If the test fails, the fix is always `npm run gen:api`.

To pull the latest spec from a running server and regenerate in one step:

```sh
# default target: http://127.0.0.1:8080
npm run sync:api

# or point at a different server
MCS_API_BASE=https://mcs.example.com npm run sync:api
```

## Pointing at a server

MCF reads the server base URL from an environment variable:

```
VITE_API_BASE_URL=http://127.0.0.1:8080
```

Copy `.env.example` to `.env.local` and set `VITE_API_BASE_URL` to the address of your MCS instance. The WebSocket connection URL is derived from the same base.

## License

Licensed under either of

- MIT license ([LICENSE-MIT](LICENSE-MIT))
- Apache License, Version 2.0 ([LICENSE-APACHE](LICENSE-APACHE))

at your option.
