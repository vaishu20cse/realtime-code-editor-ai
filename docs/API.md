# CodeCollab API

Base URL in development: `http://localhost:3001/api`

All request and response bodies use JSON. Socket.IO events are documented after the REST API.

## REST endpoints

| # | Method | Endpoint | Purpose |
|---|---|---|---|
| 1 | `GET` | `/health` | Service, database mode, and timestamp |
| 2 | `GET` | `/languages` | Supported language metadata |
| 3 | `POST` | `/rooms` | Create a collaboration room |
| 4 | `GET` | `/rooms/:roomId` | Get current room state |
| 5 | `PATCH` | `/rooms/:roomId` | Update name, language, or code |
| 6 | `DELETE` | `/rooms/:roomId` | Delete a room and its snapshots |
| 7 | `GET` | `/rooms/:roomId/participants` | List currently connected users |
| 8 | `GET` | `/rooms/:roomId/snapshots` | List up to 50 snapshots |
| 9 | `POST` | `/rooms/:roomId/snapshots` | Create a code snapshot |
| 10 | `GET` | `/rooms/:roomId/snapshots/:snapshotId` | Retrieve one snapshot |
| 11 | `DELETE` | `/rooms/:roomId/snapshots/:snapshotId` | Delete one snapshot |
| 12 | `POST` | `/execute` | Compile/run code with a time limit |
| 13 | `POST` | `/debug` | Analyze source code and diagnostics |

### Create a room

```http
POST /api/rooms
Content-Type: application/json

{
  "name": "DSA practice",
  "language": "python"
}
```

```json
{
  "room": {
    "roomId": "V1StGXR8",
    "name": "DSA practice",
    "language": "python",
    "code": "def greet(name): ...",
    "revision": 0,
    "createdAt": "2026-12-05T10:00:00.000Z",
    "updatedAt": "2026-12-05T10:00:00.000Z"
  }
}
```

### Create a snapshot

```http
POST /api/rooms/V1StGXR8/snapshots
Content-Type: application/json

{
  "label": "Before refactor",
  "author": "Aisha",
  "language": "python",
  "code": "print('hello')"
}
```

### Execute code

```http
POST /api/execute
Content-Type: application/json

{
  "language": "cpp",
  "code": "#include <iostream>\nint main(){ std::cout << 42; }",
  "stdin": ""
}
```

```json
{
  "success": true,
  "exitCode": 0,
  "stdout": "42",
  "stderr": "",
  "stage": "run",
  "timedOut": false,
  "durationMs": 83
}
```

Supported `language` values are `python`, `cpp`, and `java`. Java source must expose `public class Main`. Requests are limited to 50 KB of code, 10 KB of stdin, 30 KB of output, and at most 10 seconds.

### Analyze code

```http
POST /api/debug
Content-Type: application/json

{
  "language": "python",
  "code": "def f(items=[]):\n    items.append(1)",
  "stderr": ""
}
```

The response contains `summary`, `issues`, `optimizations`, `explanation`, and `provider`. An issue has `line`, `type`, `message`, `suggestion`, and `severity`.

## Socket.IO events

### Client to server

| Event | Payload |
|---|---|
| `room:join` | `{ roomId, name }` (acknowledged) |
| `code:change` | `{ roomId, code }` |
| `language:change` | `{ roomId, language }` |
| `cursor:move` | `{ roomId, line, column }` |

### Server to client

| Event | Payload |
|---|---|
| `room:state` | Full room object after joining |
| `participants:update` | Array of live participants |
| `code:changed` | `{ code, revision, userId }` |
| `language:changed` | `{ language, userId }` |
| `cursor:moved` | `{ userId, line, column }` |
| `presence:joined` / `presence:left` | Participant object |

## Errors

Errors use an appropriate HTTP status and a stable shape:

```json
{ "error": "Room not found" }
```
