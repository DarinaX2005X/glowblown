<p align="center">
  <picture>
    <source media="(max-width: 640px)" srcset="docs/readme/banner-narrow.jpg">
    <img src="docs/readme/banner.jpg" width="100%" alt="Glowblown: the name on a paper slip taped in a night glass shop, next to a glowing candy-stripe bell on the blowpipe and Sal the salamander by the furnace">
  </picture>
</p>

<p align="center">
  <b>Glowblown</b> is a daily glassblowing game for Reddit. Every day a customer orders one piece, like a flask or a candy-stripe bell, and you blow it from a drop of molten glass with one thumb before it cools. The finished piece cools on the windowsill next to the order, so you see how close you came to it and to everyone who blew it today.
</p>

<p align="center">
  <img src="docs/readme/chip-devvit.svg" alt="Devvit Web 0.15">
  <img src="docs/readme/chip-three.svg" alt="three.js r187">
  <img src="docs/readme/chip-react.svg" alt="React 19">
  <img src="docs/readme/chip-ts.svg" alt="TypeScript 6">
  <img src="docs/readme/chip-hono.svg" alt="Hono 4">
  <img src="docs/readme/chip-redis.svg" alt="Redis">
  <img src="docs/readme/chip-webaudio.svg" alt="Web Audio">
</p>

<p align="center">
  <a href="#how-to-play">How to play</a> &nbsp;&nbsp; <a href="#what-changes-every-day">Every day</a> &nbsp;&nbsp; <a href="#community">Community</a> &nbsp;&nbsp; <a href="#how-it-works">How it works</a> &nbsp;&nbsp; <a href="#run-it-locally">Run it</a> &nbsp;&nbsp; <a href="#fonts-sound-and-licenses">Licenses</a>
</p>

<p align="center">
  <b>Play it on Reddit:</b> <a href="https://www.reddit.com/r/glowblown_dev">today's order in r/glowblown_dev</a> &nbsp;&nbsp; <a href="https://developers.reddit.com/apps/glowblown">App page on Reddit</a>
</p>

<p align="center">
  <a href="https://www.youtube.com/watch?v=7lxpA1m0CUw"><img src="docs/readme/trailer.webp" width="720" alt="The opening of the Glowblown trailer: Sal breathes fire on a drop of molten glass, and the drop flies into the phone where the game runs inside a Reddit post"></a>
  <br>
  <a href="https://www.youtube.com/watch?v=7lxpA1m0CUw"><b>Watch the 50-second trailer with sound on YouTube</b></a>
</p>

<p align="center">
  <img src="docs/readme/loop-piece.webp" width="720" alt="A whole piece in the workshop: the order ticket flies to its pin, the drop is blown and turned, Sal breathes fire on it, the pipe tips to draw it out, the stripes twist into a bell, it cools to clear glass on the windowsill and the order comes back marked 100 percent">
  <br>
  <sub>Captured from the running game at 1.5× speed. The gestures here are the order's own master run, played through the live workshop.</sub>
</p>

<h2 align="center"><a id="how-to-play"></a><img src="docs/readme/h-how-to-play.svg" height="76" alt="How to play"></h2>

Each order is a paper ticket from a customer: a drawing of the shape, the sort of glass, the techniques of the day and sometimes a whim like "At most 2 reheats" or "6 full twists". The piece earns its last star only if it meets the whim. Your first piece ever is a forgiving practice bubble that teaches turning and breathing, and it does not count for the day.

The first touch on the glass starts the clock. The glass is alive from that moment: without turning it sags, the hot thin part swells first when you blow, and a wall blown too thin bursts. Sal, the salamander who lives in the furnace, breathes fire on the glass when you hold him. His fire drains while he breathes and comes back slowly, so a reheat is never free. Glass that gets too cold stops moving, and a piece that cools unevenly cracks.

<p align="center">
  <img src="docs/readme/phone-order.jpg" width="32%" alt="Phone: the start of a day, the order ticket for a tree-top finial taped up under the drop on the pipe">
  <img src="docs/readme/phone-fire.jpg" width="32%" alt="Phone: Sal breathes fire on a drop inside the dashed outline of a candy-stripe bell, the pinned order and the breathing dial below">
  <img src="docs/readme/phone-result.jpg" width="32%" alt="Phone: the finished bubble on the windowsill and the order returned with 99 percent, ticks for each condition and the Blow again stub">
  <br>
  <sub>The order before the first touch, Sal's fire during the work, and the returned order after cooling</sub>
</p>

Everything is done with one thumb. Where your finger lands decides the action, so you never press two things at once, and a swipe keeps the pipe turning for several seconds. On a computer the same actions sit on the mouse and a few keys.

| Action | Touch | Keyboard and mouse |
| --- | --- | --- |
| Turn the pipe | Swipe across the glass | Drag across the glass, or hold A or D |
| Blow | Hold in the breathing zone at the bottom | Hold Space |
| Heat the glass | Touch and hold Sal | Hold F |
| Pinch with the jacks | Hold a finger still on the glass, then drag along it to draw a neck | Hold the mouse still on the glass |
| Tip the pipe | Swipe up or down on the glass | Drag up or down, or hold W or S |
| Roll on the steel table | Hold the table | Hold E |
| Finish the piece | Finish on the ticket | Enter |

There is no rules screen. Each action appears when the day's order first needs it, and Sal shows the gesture once as a drawn hint. Sound starts after the first touch and can be muted with the speaker button or M, and R blows again after a piece.

<h2 align="center"><a id="what-changes-every-day"></a><img src="docs/readme/h-every-day.svg" height="76" alt="What changes every day"></h2>

Each day of the week is about one technique, and its order cannot be made without it.

| Day | Technique | What the order asks for |
| --- | --- | --- |
| Monday | Breath | Bubbles and baubles, blown round and even |
| Tuesday | Fire | Wide lanterns that need Sal's fire to stay workable |
| Wednesday | Jacks | Flasks and double gourds, pinched with the jacks |
| Thursday | Gravity | Long necks, teardrops and icicles, drawn out by tipping the pipe |
| Friday | Spin | Bells and saucers, opened by fast turning, some with stripes that twist |
| Saturday | Master | Hard glass and several techniques in one piece |
| Sunday | Commission | A piece sent in by another player, or the shop's own order |

<p align="center">
  <img src="docs/readme/week.jpg" width="100%" alt="One week of orders on the pipe, Monday to Sunday: a round bubble, a wide lantern, a capped bauble pinched with the jacks, a striped icicle, a candy-stripe bell, a long tree-top finial and a bauble">
</p>

The glass changes too. Clear glass is soft and forgiving, hard glass sets sooner, cobalt cools fast, gold ruby is clear until Sal's fire strikes it red, and opal is milky and holds its shape. Some orders carry coloured stripes that twist when the glass turns while it is drawn out.

<p align="center">
  <img src="docs/readme/glass.jpg" width="100%" alt="Five finished pieces on the windowsill in moonlight: a clear striped bell, a hard glass carafe, a cobalt teardrop, a gold ruby lantern and an opal double gourd">
</p>

Customers come back. A lighthouse keeper, a perfumer, a clockmaker and others each have their own taste in shapes and their own words for a piece that is whole, off the drawing, cracked or burst. From 9 to 16 December the orders are ornaments: baubles, icicles, candy-stripe bells and tree-top finials.

Every order can be made, because it is generated backwards from a real run. A master plays a short program on the same simulation, the piece that comes out becomes the shape on the ticket, and the master's run becomes the par to beat. A day is dropped if the master could earn full marks without the day's technique.

<h2 align="center"><a id="community"></a><img src="docs/readme/h-community.svg" height="76" alt="Community"></h2>

A piece earns up to three stars: it survived cooling, it matches the order to at least 90 percent, and every whim on the ticket was met. The score ranks the day's log, where the three best pieces stand as glass on a lit board and everyone else is a line with the drawing of their piece. A finished piece on today's order keeps your streak going, and your pieces fill a shelf with a board for each week, where a missed day leaves an empty ring.

The game works with nobody else around, because the master's piece is always there to beat and your own pieces fill your shelf. With other players there is more to do after a piece. Each of these is a button of yours, and nothing is posted without it.

| Button | What it does |
| --- | --- |
| Challenge | Posts your piece as a post in the feed that others answer with one tap. They blow the same order beside a ghost of your run, played tick for tick next to theirs. |
| Comment | Puts your piece, with a picture of it, and its result under the day's pinned comment. The text is shown before it is sent. |
| Commission it | Hands your piece to the community as an order. The most popular one becomes the next Sunday's order, and moderators can pick one by hand. |
| Flair | Sets your flair to a rank by the number of whole pieces you have made: Apprentice, Gaffer, Master Gaffer. |

<p align="center">
  <img src="docs/readme/loop-race.webp" width="720" alt="A Challenge: the rival's glass blows on its own pipe by the furnace with their name on a callout, while the player blows the same twisted-cane bell beside it">
  <br>
  <sub>A Challenge race, captured from the running game at 1.5× speed. The rival's run plays on its own pipe by the furnace.</sub>
</p>

<p align="center">
  <img src="docs/readme/feed-daily.jpg" width="32%" alt="Today's post in the feed: a prerendered workshop with the drop on the pipe, a tape saying how many glassblowers played today, and the order ticket with the Start blowing stub">
  <img src="docs/readme/feed-challenge.jpg" width="32%" alt="A Challenge post in the feed: the rival's piece on the windowsill, their name on tape and the question Can you blow a better one">
  <img src="docs/readme/feed-played.jpg" width="32%" alt="The same post after playing: the finished bubble on the windowsill and the order marked 99 percent, better than 60 percent of today's glassblowers, with the Blow again stub">
  <br>
  <sub>Today's post in the feed, a Challenge post, and today's post after you played</sub>
</p>

<h2 align="center"><a id="how-it-works"></a><img src="docs/readme/h-how-it-works.svg" height="76" alt="How it works"></h2>

Glowblown is a Devvit Web app. The feed post is a light inline view in React over a prerendered picture of the shop, and tapping it opens the workshop, a three.js scene with a glass shader. The tickets, buttons and results are paper, tape and drawn lines from one design system.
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

The simulation is one plain module with no browser or clock in it, and three parts of the game use it. The workshop runs it live. The order generator plays a master through it to build each day. The server replays every attempt from its log of gestures, so a score cannot be invented by the client. For the replay to match the player's phone bit for bit, the simulation uses only the four basic operations and square roots, which every engine rounds the same way, and its own sine, cosine and exponent. Lint forbids the engine's native versions inside it, and a script runs the same attempt in Node, Chromium, WebKit and Firefox and compares the results.

Redis keeps what a day needs: the order, the board, each player's best piece and its log, the shelf, the streak, the Challenges and the community orders. Every key expires within 30 days. A cron job posts the new order shortly after midnight UTC, moderators have menu items to post a day by hand, and days older than 30 are closed.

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

<h2 align="center"><a id="run-it-locally"></a><img src="docs/readme/h-run-it.svg" height="76" alt="Run it locally"></h2>

Node 22 or newer.
```
npm install
npm run dev:local
```

The game opens at http://localhost:5173/game.html and the post in the feed at http://localhost:5173/splash.html. The local mode runs the real server code over an in-memory store and a stand-in for Reddit, with a few other players already on the board, so nothing is saved after a restart and no account is needed. The address takes `?day=YYYY-MM-DD` to open another day's order, `?post=daily|challenge|commission|sunday` to open another kind of post, `?user=anon` or `?user=<name>` to change the player, and `?crowd=0` for an empty subreddit. The server accepts pieces for today and the 29 days before it.

| Command | What it does |
| --- | --- |
| `npm run check` | Types, lint, tests, the production build and an audit of what Reddit would receive. It has to pass before anything is uploaded. |
| `npm test` | Only the tests: the simulation's reference results, every order of the next 60 days being solvable, the replay time budget, the whole API flow with two players, and key expiry. |
| `npm run check:engines` | The same attempt in Node, Chromium, WebKit and Firefox, compared bit for bit. Needs the browsers from `npx playwright-core install webkit chromium firefox`. |
| `npm run dev` | Playtest on Reddit. Needs `npx devvit login` once, and uses the `glowblown_dev` test subreddit. |
| `npm run deploy` | Runs the check, then uploads a private version with `devvit upload`. |

To try it in a subreddit, upload the app with `npm run deploy`, install it into a public subreddit with fewer than 200 members, and use the moderator menu item "Glowblown: post today's order". The item "Glowblown: post the order of a date" makes a post for any of the last 30 days. There are no secrets or environment variables: `DEVVIT_SUBREDDIT` only picks another playtest subreddit.

The game was run in desktop browsers while it was built. On weaker phones the picture quality steps down on its own (resolution first, then particles), while the glow and sag of the glass stay.

The pictures in this file are recorded from the local game with `node docs/readme/capture.mjs http://localhost:5173 <folder>` while `npm run dev:local` runs, and `node docs/readme/build-loops.mjs <folder>` turns its screencasts into the loops (it needs ffmpeg).

<h2 align="center"><a id="fonts-sound-and-licenses"></a><img src="docs/readme/h-licenses.svg" height="76" alt="Fonts, sound and licenses"></h2>

Two typefaces, both under the SIL Open Font License and shipped from the app's own files: Bricolage Grotesque for printed words and figures, and Shantell Sans for the handwriting of the shop. The licence texts are next to the font files in `public/fonts`.

The sound is synthesised in the browser with Web Audio, with no recorded files: the furnace's hum, the hiss of the jacks, the ring of cooling glass, the crack. It starts after the first touch and can be muted.

The 3D scene, Sal and every picture are made for this game. three.js, React and Hono are used under their own licences, and the project itself is BSD-3-Clause.
