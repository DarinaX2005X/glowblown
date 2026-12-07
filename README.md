# Glowblown

Glowblown is a daily glassblowing game for Reddit. Every day the shop gets one order, such as a flask, a lantern or a double gourd, and you turn the pipe, blow, pinch and reheat a live drop of molten glass with one thumb until it takes the shape on the ticket. Sal, the salamander who lives in the furnace, breathes the fire when you touch him. When you finish, the piece cools from orange to clear glass on a windowsill, and you see how close it came to the order, to the master's own piece and to everyone else who blew it that day.

The glass is alive from the first second. Without turning it sags, where it is hot and thin it swells first, and a wall that is blown too thin starts to sing before it bursts. A piece that cools unevenly cracks, and the crack shows in the finished glass.

## How to play

Each order is a ticket from a customer: a drawing of the shape, the sort of glass, the technique of the day and a short note saying why they want it. Some tickets add a whim, such as "At most 2 reheats" or "Walls under 2 mm", and the piece only earns its last star if it meets it. Your first piece ever is a forgiving bubble that teaches the turning and the breath.

| Gesture | Touch | Keyboard and mouse |
| --- | --- | --- |
| Turn the pipe | Swipe across the glass | Drag across the glass, or hold A or D |
| Blow | Hold in the breathing zone at the bottom | Hold Space |
| Heat the glass | Touch and hold Sal | Hold F |
| Pinch with the jacks | Hold a finger still on the glass, drag along it to draw a neck | Hold the mouse still on the glass |
| Tip the pipe | Swipe down on the glass | Drag down, or hold S |
| Roll on the steel table | Hold the table | Hold E |
| Finish the piece | Finish button | Enter |

Sound is on after the first touch and can be muted with the speaker button (M on the keyboard). R blows again after a piece.

Glass that gets too cold stops moving, and cold glass cracks in Sal's flame. His fire has fuel that drains while he breathes and comes back slowly, so a reheat is never free.

## What changes every day

Each day of the week is about one technique, and the order is built so that it cannot be made without it.

| Day | Technique | What the order asks for |
| --- | --- | --- |
| Monday | Breath | Bubbles and baubles, blown round and even |
| Tuesday | Fire | Wide lanterns that need Sal's fire to stay workable |
| Wednesday | Jacks | Flasks and double gourds, pinched with the jacks |
| Thursday | Gravity | Long necks, teardrops and icicles, drawn out by tipping the pipe |
| Friday | Spin | Saucers and bells, opened by fast turning and with stripes that twist |
| Saturday | Master | Hard glass and several techniques in one piece |
| Sunday | Commission | A piece sent in by another player, or the shop's own order |

The glass changes too. Clear is soft and forgiving, hard glass sets sooner, cobalt cools fast, gold ruby is clear until Sal's fire strikes it red, and opal is milky and holds its shape. Some orders carry coloured stripes that twist when the glass is turned while it is drawn out.

From 9 to 16 December the orders are ornaments: baubles, icicles, candy-stripe bells and tree-top finials.

Every order can be made. It is generated backwards from a real run: a master plays a short program on the same simulation, the piece that comes out becomes the shape on the ticket, and the master's run becomes the par to beat.

## Scores and other players

A piece earns up to three stars: it survived cooling, it matches the order to at least 90 percent, and every whim on the ticket was met. The score ranks the day's leaderboard, and a finished piece on today's order keeps your streak going. Everything works with nobody else around: the master's piece is always there to beat, and your own pieces fill your shelf.

With other players there is more to do after a piece. Challenge posts your piece as a post that others can answer with one tap, racing a ghost of your run. Comment puts your piece and its result under the day's pinned comment. Commission it hands your piece to the community as an order, and the most popular one becomes Sunday's order. All of these run from a button of yours, and nothing is posted without it.

## Run it locally

Node 22 or newer.

```
npm install
npm run dev:local
```

The game opens at http://localhost:5173/game.html and the post in the feed at http://localhost:5173/splash.html. The address takes `?day=YYYY-MM-DD` to play another day's order, `?post=daily|challenge|commission|sunday` to open another kind of post, and `?user=anon` or `?user=<name>` to change the player.

`npm run check` runs the types, lint, tests and the production build, and checks what Reddit would receive. It has to pass before anything is uploaded.
