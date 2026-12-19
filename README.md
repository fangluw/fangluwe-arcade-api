# fangluwe-arcade-api

The Hono + MongoDB backend for Carmen's Arcade. It handles accounts and sessions,
Battleship over HTTP, and **real-time Liar's Dice over WebSockets**. Game rules come from
the published package [`@fangluw/arcade-core`](https://www.npmjs.com/package/@fangluw/arcade-core),
the same one the frontend uses.

## Run it locally

You need Node 20.6 or later and a MongoDB connection string (Atlas works).

```bash
cp .env.example .env   # then fill in MONGODB_URI and TICKET_SECRET
npm install
npm run dev            # http://localhost:3000, sockets on ws://localhost:3000/ws
```

| Variable        | What it's for                                                         |
| --------------- | --------------------------------------------------------------------- |
| `MONGODB_URI`   | Your MongoDB connection string                                        |
| `MONGODB_DB`    | Database name (defaults to `arcade`)                                  |
| `TICKET_SECRET` | Signs socket tickets. A long random string, different from any other |
| `PORT`          | Defaults to 3000. Render sets this for you                            |

To generate a secret: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

## TypeScript

The whole API is TypeScript (`strict` is on, `allowJs` is off, and there is no `any`).
Game rules, the Battleship board types and the socket message types all come from
`@fangluw/arcade-core`, so nothing is redefined here. Check it with:

```bash
npm run check   # tsc --noEmit
```

## How the pieces fit

```
Browser ──HTTP──> SvelteKit ──HTTP──> this API (lobby, accounts, tickets)
Browser ──────────WebSocket─────────> this API /ws (the live game)
```

1. The browser asks SvelteKit's `/ticket` endpoint for a ticket. SvelteKit forwards the
   login cookie to `GET /api/ticket`, which signs a ticket that **expires in 30 seconds**.
2. The browser opens `ws://…/ws` and sends the ticket as its first message.
3. The API checks the signature, seats the player (if the room is waiting), and from then
   on sends each player their own view of the game whenever anything changes.

A ticket is needed because on Render the frontend and API are on different hosts, so the
login cookie never reaches the socket.

## HTTP endpoints for Liar's Dice

| Method and path                 | What it does                                                    |
| ------------------------------- | --------------------------------------------------------------- |
| `GET /api/liars-dice/games`     | Open rooms, and the rooms you're in                             |
| `POST /api/liars-dice/games`    | Creates a room with you in the first seat                       |
| `GET /api/liars-dice/games/:id` | Your view of a room. **409** if it started without you, or full |
| `GET /api/ticket`               | A 30-second socket ticket for the logged-in user                |
| `GET /ws`                       | Upgrades to a WebSocket (see below)                             |

Joining, starting, bidding and challenging all happen over the socket.

## Socket messages

Every message is JSON with a `type` and a `payload`. The shapes are defined as TypeScript
types (`ClientMessage` and `ServerMessage`) in `@fangluw/arcade-core/liars-dice`, and both
this API and the frontend import them, so the compiler catches any disagreement.

### Browser to API

```jsonc
{ "type": "auth",  "payload": { "ticket": "eyJ…", "gameId": "6b24…" } } // must be first
{ "type": "start", "payload": {} }
{ "type": "bid",   "payload": { "quantity": 3, "face": 4 } }
{ "type": "liar",  "payload": {} }
```

### API to browser

```jsonc
{ "type": "state", "payload": { /* GameView: this player's view only */ } }
{ "type": "error", "payload": { "code": "CONFLICT", "message": "It's not your turn." } }
```

A `state` payload holds the seats (name, dice count, whose turn, who is connected), your
own dice, the current bid, and the last challenge. **Other players' dice are never sent**
until a challenge reveals them.

Error codes: `BAD_MESSAGE`, `NOT_AUTHENTICATED`, `NOT_FOUND`, `CANNOT_JOIN`, `FORBIDDEN`,
`CONFLICT`. A refused move is sent only to the player who sent it.

### Close codes

| Code | Meaning                                   | What the browser does          |
| ---- | ----------------------------------------- | ------------------------------ |
| 4001 | Ticket missing, forged or expired         | Gets a new ticket, reconnects  |
| 4004 | No game with that id                      | Stops and shows the message    |
| 4009 | Game started without you, or room is full | Stops and shows the message    |

### Validation

Every incoming message goes through `parseClientMessage` from the package, which rejects
anything that isn't one of the four shapes above. Then the rules check it: whose turn it
is, whether the bid beats the last one, and so on. Messages over 4 KB are refused.

## Rooms, presence and reconnection

- **Rooms live in memory** (`socket/rooms.ts`) while anyone has the game open. The first
  socket in loads the game from MongoDB; when the last one leaves, it's dropped from memory.
- **Every change is saved** to MongoDB in order, so finished games (and games in
  progress) survive an API restart.
- **Presence:** a player is online while they have at least one socket open. A closed tab
  shows as away right away. A connection that goes silent (sleeping laptop, lost wifi) is
  caught by a ping every 15 seconds and dropped if it doesn't answer.
- **Reconnecting:** a player who comes back gets the current state, including their own dice.

## Game decisions

- **Variant:** each player starts with 5 dice. **Ones are wild** (they count as every face),
  so bids must be on faces 2 to 6. A bid must raise the quantity, or keep it and raise the
  face. The loser of a challenge loses one die and starts the next round.
- **Starting:** opening a waiting room's link takes a seat (up to 6). Any seated player can
  start once **at least 3 are connected**. Anyone who left the lobby is dropped at the
  start. After that, the link answers 409 to everyone else.
- **A missing player:** if it's the turn of someone who is disconnected, the game waits
  **30 seconds**. If they're not back, they forfeit their dice and play moves on. If that
  leaves one player with dice, that player wins. So the game can drop below 3 players
  mid-game (as it does when players are knocked out) and still finish.

## Deploying to Render

Create a Web Service from this repo with build command `npm install` and start command
`npm start`. Add `MONGODB_URI`, `MONGODB_DB` and `TICKET_SECRET` under Environment.
Free services sleep when idle; the frontend nudges this API awake when someone visits, and
nothing pings it on a timer.
