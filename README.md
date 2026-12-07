<!-- IMAGE banner: docs/readme/banner.svg (dark and narrow variants through <picture>), alt "Glowblown: a glowing drop of glass on a pipe inside the dashed outline of today's order" -->

<p align="center">
  <b>Glowblown</b> is a daily glassblowing game for Reddit. Each day the hot shop gets one order, such as a flask, a lantern or a double gourd. You turn the pipe, blow, pinch and reheat a live drop of molten glass until it takes the shape on the ticket, and Sal, the salamander who lives in the furnace, breathes the fire when you touch him. The piece then cools to clear glass on the windowsill, and you see how close it came to the order, to the master's own piece and to everyone else who blew it that day.
</p>

<!-- IMAGE chips: one row of stack chips in the product's style, docs/readme/chip-*.svg: Devvit Web, three.js, React, TypeScript, Hono, Redis -->

<p align="center">
  <a href="#how-to-play">How to play</a> &nbsp; <a href="#what-changes-every-day">Every day</a> &nbsp; <a href="#scores-and-other-players">Other players</a> &nbsp; <a href="#how-it-works">How it works</a> &nbsp; <a href="#run-it-locally">Run it</a> &nbsp; <a href="#fonts-sound-and-licenses">Licenses</a>
</p>

<p align="center">
  Demo post on Reddit: DEMO_POST_URL
</p>

<!-- IMAGE loop: docs/readme/loop.webp, about ten seconds of a real first piece, from the hot drop to the cooled bubble. Caption: Captured from the running game. -->

## Why it is fun to play

The glass is alive from the first second. Without turning it sags, where it is hot and thin it swells first, and a wall that is blown too thin starts to sing before it bursts. A piece that cools unevenly cracks, and the crack shows in the finished glass. Nothing runs by itself: you decide when to turn, how long to breathe, when to call for fire and where to pinch.

Everything is done with one thumb on a phone. Where your finger lands decides the action, so you never have to press two things at once, and the turn of the pipe carries on for several seconds after a swipe. On a computer the same actions sit on the mouse and a few keys.

<!-- IMAGE row of three phone screenshots, same framing: the order ticket of a day, a drop being blown, the finished piece with its result ticket. Caption under them in one line. -->

## How to play

Each order is a ticket from a customer: a drawing of the shape, the sort of glass, the techniques of the day and a note from the customer. Some tickets add a whim, such as "At most 2 reheats" or "Walls under 2 mm", and the piece only earns its last star if it meets it. Your first piece ever is a forgiving practice bubble that teaches the turning and the breath, and it does not count for the day.

The first touch on the glass starts the clock. Finish hands the piece in, and the glass cools on the sill.

| Action | Touch | Keyboard and mouse |
| --- | --- | --- |
| Turn the pipe | Swipe across the glass | Drag across the glass, or hold A or D |
| Blow | Hold in the breathing zone at the bottom | Hold Space |
| Heat the glass | Touch and hold Sal | Hold F |
| Pinch with the jacks | Hold a finger still on the glass, then drag along it to draw a neck | Hold the mouse still on the glass |
| Tip the pipe | Swipe up or down on the glass | Drag up or down, or hold W or S |
| Roll on the steel table | Hold the table | Hold E |
| Finish the piece | Finish on the ticket | Enter |

Sound starts after the first touch and can be muted with the speaker button, or M on the keyboard. R blows again after a piece.

Glass that gets too cold stops moving, and glass that is far too cold cracks when it meets Sal's flame. His fire has fuel that drains while he breathes and comes back slowly, so a reheat is never free. Each action appears when the day's order first needs it, and a short drawn hint shows the gesture, so there is no rules screen.

## What changes every day

Each day of the week is about one technique, and the order is built so that it cannot be made without it.

| Day | Technique | What the order asks for |
| --- | --- | --- |
| Monday | Breath | Bubbles and baubles, blown round and even |
| Tuesday | Fire | Wide lanterns that need Sal's fire to stay workable |
| Wednesday | Jacks | Flasks and double gourds, pinched with the jacks |
| Thursday | Gravity | Long necks, teardrops and icicles, drawn out by tipping the pipe |
| Friday | Spin | Bells and saucers, opened by fast turning, some with stripes that twist |
| Saturday | Master | Hard glass and several techniques in one piece |
| Sunday | Commission | A piece sent in by another player, or the shop's own order |

The glass changes too. Clear is soft and forgiving, hard glass sets sooner, cobalt cools fast, gold ruby is clear until Sal's fire strikes it red, and opal is milky and holds its shape. Some orders carry coloured stripes that twist when the glass is turned while it is drawn out.

Customers come back. A lighthouse keeper, a perfumer, a beekeeper and others each have their own taste in shapes and their own words for a piece that is whole, off the drawing, cracked or burst, so the same result reads differently from day to day.

From 9 to 16 December the orders are ornaments: baubles, icicles, candy-stripe bells and tree-top finials.

Every order can be made. It is generated backwards from a real run: a master plays a short program on the same simulation, the piece that comes out becomes the shape on the ticket, and the master's run becomes the par to beat. A day is dropped if the master could earn full marks without the day's technique.

<!-- IMAGE row of three phone screenshots of tickets from different days (for example a capped bauble, a candy-stripe bell, a tree-top finial), then one caption line. -->

## Scores and other players

A piece earns up to three stars: it survived cooling, it matches the order to at least 90 percent, and every whim on the ticket was met. The score ranks the day's leaderboard, where the three best pieces stand as glass on a lit board and everyone else is a line in the annealer's log with the drawing of their piece. A finished piece on today's order keeps your streak going. Your pieces fill a shelf with a board for each week, and a day you missed leaves an empty ring.

Everything works with nobody else around: the master's piece is always there to beat, and your own pieces fill your shelf. With other players there is more to do after a piece. Each of these is a button of yours, and nothing is posted without it.

| Button | What it does |
| --- | --- |
| Challenge | Posts your piece as a post in the feed that others answer with one tap. They blow the same order beside a ghost of your run, played tick for tick next to theirs. |
| Comment | Puts your piece, with a picture of it, and its result under the day's pinned comment. The text is shown before it is sent. |
| Commission it | Hands your piece to the community as an order. The most popular one becomes the next Sunday's order, and moderators can pick one by hand. |
| Flair | Sets your flair to a rank by the number of whole pieces you have made: Apprentice, Gaffer, Master Gaffer. |

<!-- IMAGE row: the feed post of the day, the result ticket with its three buttons, the day's log. -->

## How it works

Glowblown is a Devvit Web app. The feed post is a light inline view in React and a pre-rendered picture of the shop. Tapping it opens the workshop, which is a three.js scene drawn with a glass shader, and the tickets, buttons and results are paper, tape and drawn lines from the same design system.
```mermaid
flowchart TD
  subgraph client["Phone or browser"]
    G["<b>Workshop</b><br/>three.js scene, one-thumb input"]
    S["<b>Glass simulation</b><br/>fixed 60 steps a second"]
  end
  subgraph server["Devvit server (Hono)"]
    R["<b>Replay</b><br/>same simulation, from the first step"]
    O["<b>Order of the day</b><br/>generated from the date"]
  end
  DB[("Redis<br/>boards, pieces, streaks")]
  G -->|gestures| S
  S -->|"log of gestures"| R
  O -->|order| G
  O --> R
  R -->|"score, rank"| DB
  class R,O dashed
  classDef dashed stroke-dasharray: 4 3
```

Solid boxes run on the player's device, dashed ones on the server. The score that ranks the board is always the one the server computes.

The glass is a body of revolution: a stack of 64 rings, each with a radius, a wall thickness and a temperature, and a volume of glass that stays constant. Heat sets how runny each ring is, so the hot thin part swells first when you blow, a wall tips down when the pipe stops turning, the jacks push glass along the axis, and the surface cools faster than the core. That is why a piece with uneven walls cracks as it cools.

The simulation is one plain module with no browser or clock in it, shared by three users. The game runs it live. The order generator plays a master through it to build each day. The server replays every attempt from a log of the gestures, so a score cannot be invented by the client. For the replay to give the same result as the player's phone, the simulation uses only the four basic operations and square roots, which every engine rounds the same way, and its own sine, cosine and exponent. Lint forbids the engine's native versions inside it, and a script runs the same attempt in Node, Chromium, WebKit and Firefox and compares the results bit for bit.

Redis keeps what a day needs: the order, the board, each player's best piece and its log, the shelf, the streak and the Challenge and community orders. Every key expires within 30 days. A cron job posts the new order shortly after midnight UTC, and moderators have menu items to post a day by hand. Days older than 30 are closed.

| Part | Where |
| --- | --- |
| Glass simulation, orders, scoring | `src/shared/sim` |
| Customers and their notes | `src/shared/content` |
| Routes, Reddit actions, boards, posts | `src/server` |
| Workshop, input, three.js scene, Sal | `src/client/game` |
| Result ticket, race, shelf, log | `src/client/result`, `src/client/shelf`, `src/client/board` |
| Feed post | `src/client/splash` |
| Synthesised sound | `src/client/audio` |
| Design system used by every screen | `kit` |

## Run it locally

Node 22 or newer.
```
npm install
npm run dev:local
```

The game opens at http://localhost:5173/game.html and the post in the feed at http://localhost:5173/splash.html. The local mode runs the real server code over an in-memory store and a stand-in for Reddit, with a few other players already on the board, so nothing is saved after a restart and no account is needed. The address takes `?day=YYYY-MM-DD` to play another day's order, `?post=daily|challenge|commission|sunday` to open another kind of post, `?user=anon` or `?user=<name>` to change the player, and `?crowd=0` for an empty subreddit.

| Command | What it does |
| --- | --- |
| `npm run check` | Types, lint, tests, the production build and an audit of what Reddit would receive. It has to pass before anything is uploaded. |
| `npm test` | Only the tests: the simulation's reference results, every order of the next 60 days being solvable, the replay time budget, the whole API flow with two players, and key expiry. |
| `npm run check:engines` | The same attempt in Node, Chromium, WebKit and Firefox, compared bit for bit. Needs the browsers from `npx playwright-core install webkit chromium firefox`. |
| `npm run dev` | Playtest on Reddit. Needs `npx devvit login` once, and uses the `glowblown_dev` test subreddit. |
| `npm run deploy` | Runs the check, then uploads a private version with `devvit upload`. |

To try it in a subreddit, upload the app with `npm run deploy`, install it into a public subreddit with fewer than 200 members, and use the moderator menu item "Glowblown: post today's order". The item "Glowblown: post the order of a date" makes a post for any of the last 30 days. There are no secrets or environment variables: `DEVVIT_SUBREDDIT` only picks another playtest subreddit.

The game was run in desktop browsers while it was built. On weaker phones the picture quality steps down on its own (resolution first, then particles), while the glow and sag of the glass stay.

## Fonts, sound and licenses

Two typefaces, both under the SIL Open Font License and shipped from the app's own files: Bricolage Grotesque for printed words and figures, and Shantell Sans for the handwriting of the shop. The licence texts are next to the font files in `public/fonts`. The sound is synthesised in the browser with Web Audio, with no recorded files: the furnace's hum, the hiss of the jacks, the ring of cooling glass, the crack. It starts after the first touch and can be muted. The 3D scene, Sal and every picture are made for this game. three.js, React and Hono are used under their own licences, and the project itself is BSD-3-Clause.
