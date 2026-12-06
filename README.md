# CodeCollab

A portfolio-ready real-time collaborative code editor with synchronized editing and cursor presence, multi-language code execution, snapshots, and a Python-based debugging assistant.

![Stack](https://img.shields.io/badge/React-18-61dafb) ![Socket.IO](https://img.shields.io/badge/Socket.IO-4-ffffff) ![Node](https://img.shields.io/badge/Node-20-5fa04e) ![MongoDB](https://img.shields.io/badge/MongoDB-8-47a248) ![Python](https://img.shields.io/badge/Python-3.13-3776ab)

## Highlights

- **Low-latency collaboration:** Socket.IO room sessions synchronize code, language changes, participants, and cursor line/column positions.
- **Three execution toolchains:** Python 3, C++17, and Java compile/run in isolated temporary directories with input, output, and time limits.
- **Debug assistant microservice:** Python AST/static analysis finds syntax errors and risky patterns and explains common stack traces. Add any OpenAI-compatible API key for richer model-based responses.
- **Persistent room history:** MongoDB stores room state and the latest 50 named snapshots. Development automatically falls back to an in-memory store when MongoDB is absent.
- **Portfolio-grade UI:** responsive dark workspace, presence indicators, output console, snapshot restore, and analysis findings.
- **Documented and tested:** 13 REST endpoints, Socket.IO event contracts, a Postman collection, and backend integration tests.

## Architecture

```text
React + Vite (5173)
  ├── REST /api ───────────► Express API (3001) ─────► MongoDB
  └── Socket.IO /socket.io ► Collaboration gateway
                                  │
                                  ├──► Local compiler/runtime (Python, g++, javac)
                                  └──► Python debugger service (8001)
```

## Run locally

Requirements: Node.js 20+, Python 3.11+, and optionally MongoDB, `g++`, and `javac`.

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. The development script starts the Vite client, Node API/WebSocket server, and Python debugger together. If MongoDB is not running, the server uses in-memory persistence.

Run tests and a production build:

```bash
npm test
npm run build
```

## Run with Docker

```bash
cp .env.example .env
docker compose up --build
```

Open `http://localhost:3001`. Compose starts the application, Python debugger, and MongoDB with a persistent volume.

## Optional LLM analysis

The default debugger is deterministic, private, and needs no key. To enrich findings through an OpenAI-compatible API, set:

```env
AI_API_KEY=your-key
AI_BASE_URL=https://api.openai.com/v1
AI_MODEL=gpt-4o-mini
```

The Python service automatically falls back to local static analysis if the provider cannot be reached.

## Project layout

```text
client/               React UI and Socket.IO client
server/src/           Express routes, collaboration events, stores, executor
server/test/          Integration tests for all API groups
debugger/app.py       Standalone Python analysis microservice
docs/API.md           REST and Socket.IO contract
postman/               Importable API collection
docker-compose.yml    App + debugger + MongoDB
```

## Security note

The local executor uses no shell, enforces size/time limits, and creates a new temporary directory per run. That is suitable for a local demo—not for running untrusted public submissions. Before public deployment, move execution to disposable, non-root containers or microVMs with no network, read-only roots, CPU/memory/PID limits, syscall filtering, and a queued worker architecture.

## Stronger resume bullets

- Built a room-based collaborative editor with **React, Node.js, and Socket.IO**, synchronizing edits, language state, presence, and cursor locations over low-latency WebSocket events.
- Developed a standalone **Python debugging microservice** that performs AST/static analysis, explains runtime diagnostics, and supports optional LLM enrichment for Python, C++17, and Java.
- Designed and tested **13 REST endpoints**, implemented bounded multi-language execution, and persisted room state plus versioned code snapshots in **MongoDB**.
