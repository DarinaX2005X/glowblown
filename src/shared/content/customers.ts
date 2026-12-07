// The regulars of the shop and what they say about a finished piece. Each reaction kind has one line
// or two, so a player who blows again does not read the same sentence five times in a row.
// Voices differ on purpose: the lighthouse keeper is plain, the perfumer exact, the collector severe.

import type { Customer, CustomerId, ReactionKind } from './types';

export type Lines = Record<ReactionKind, readonly string[]>;

type Entry = Customer & { lines: Lines };

const ENTRIES: readonly Entry[] = [
  {
    id: 'marit',
    name: 'Marit Holm',
    role: 'lighthouse keeper',
    lines: {
      great: ["That is the lamp I pictured. I'll carry it up the stairs myself."],
      good: ["It will do the job. It's a little off the drawing, but the light won't mind."],
      loose: ["It's whole and it's glass, and it still isn't the lamp I asked for. I can't put this in the tower."],
      missed: ['The shape is right and I am grateful. I asked for something else on the form as well.'],
      cracked: [
        "There's a crack through it. The first gale would find it, so I can't hang this.",
        "It cooled too fast and split. Lamp glass can't have a crack, the wind finds every one.",
      ],
      shattered: ['It came apart while it cooled. The lamp room stays dark a little longer.'],
      dropped: ['The glass pulled off the pipe and fell. Keep it turning while it is hot, or it sags.'],
      burst: [
        "It burst. A lamp can't be that thin.",
        'The bubble went and there is glass all over the bench. Is Sal all right?',
      ],
      unfinished: ['Nothing came off the pipe, so the tower stays dark tonight.'],
    },
  },
  {
    id: 'odile',
    name: 'Odile Marchetti',
    role: 'perfumer',
    lines: {
      great: ["That's the bottle. Hold it to the light and you can already see the scent in it."],
      good: ["Quite lovely. The line isn't what I drew, but I'll fill it and see how it sits."],
      loose: ["It's a bottle, I suppose. It isn't mine, and my scent won't sit well in it."],
      missed: ['Beautiful, but I was specific about one more thing, and the glass has ignored me.'],
      cracked: [
        'A hairline crack. It would weep scent for a week, and I cannot sell that.',
        'It cooled badly and split. What a shame, the shape was on its way.',
      ],
      shattered: ['It shattered in the cooling. I heard it from the doorway.'],
      dropped: ['The glass fell off the pipe before it was a bottle. We will try again.'],
      burst: [
        'The bubble burst. The walls must have been as thin as breath.',
        'It popped. I do ask for thin glass, though not that thin.',
      ],
      unfinished: ['Nothing at all on the pipe. The scent will have to wait.'],
    },
  },
  {
    id: 'bram',
    name: 'Bram Tessel',
    role: 'beekeeper',
    lines: {
      great: ["That's a proper piece. The first jar of the new honey goes in it."],
      good: ["It'll hold honey, and honey isn't picky. It's a little off the drawing, though."],
      loose: ["It's whole and it's glass, but it isn't what I ordered. I'd spill more than I'd pour."],
      missed: ['The shape is what I wanted, thank you. I asked for one more thing and it is not there.'],
      cracked: [
        'It cracked as it cooled. Honey would find that crack by supper.',
        "There's a split in it. I can't sell honey in a jar that leaks, even a little.",
      ],
      shattered: ['It came apart in the cooling. The bees would have made less mess.'],
      dropped: ['The glass fell off the pipe. Keep a firm hand and let it turn.'],
      burst: [
        'It burst. All that breath and no jar to show for it.',
        'Pop. Honey jars are meant to hold things, so I should have said to leave some glass in them.',
      ],
      unfinished: ["Nothing came off the pipe today. I'll wait, the bees do."],
    },
  },
  {
    id: 'dov',
    name: 'Captain Dov',
    role: 'retired ferry captain',
    lines: {
      great: ["That's seaworthy. The ferry sails in it tonight."],
      good: ["She'll float. A bit off the drawing, but nobody checks the lines of a bottle."],
      loose: ["That's glass, but it isn't what I drew. I can't get a ship through it."],
      missed: ['Right shape, and I thank you. The rest of what I asked for was ignored, and a ship needs her whole crew.'],
      cracked: [
        "It's cracked from end to end. A ship in a leaking bottle is a wreck.",
        "Split when it cooled. I've seen better luck on a ferry in January.",
      ],
      shattered: ["It went to pieces. I'll sweep, and then I'll sit down."],
      dropped: ['It fell right off the pipe and onto the floor. Hold your course.'],
      burst: ['It burst. All that air for nothing.', "A bubble gone. I've seen more patient storms."],
      unfinished: ["Nothing on the pipe. The tide won't wait for it."],
    },
  },
  {
    id: 'hester',
    name: 'Hester Quill',
    role: 'keeps the garden at the old rail station',
    lines: {
      great: ["It's perfect. The sparrows will be arguing over it by morning."],
      good: ["It will hold water and it will hold birds. A bit off the drawing, and the birds won't mind."],
      loose: ["It's glass, but it's the wrong shape. A bird can't bathe in that."],
      missed: ['The shape is lovely and the birds will like it. I asked for something else as well, and I do not see it.'],
      cracked: [
        "It's cracked, and the water would be through in an hour. I can't put it out.",
        'A crack right across it. The first frost would split it the rest of the way.',
      ],
      shattered: ["It shattered. I'll tell the sparrows to be patient."],
      dropped: ["The glass slid off the pipe. Keep it turning, it can't hang on forever."],
      burst: [
        'It burst. A smaller bubble next time, the birds need less glass than you think.',
        'It went off like a firecracker. Even the pigeons looked up.',
      ],
      unfinished: ['Nothing came off the pipe, so the garden stays dry for now.'],
    },
  },
  {
    id: 'tobias',
    name: 'Tobias Wren',
    role: 'clockmaker',
    lines: {
      great: ['Exactly to tolerance. It goes over the movement tonight.'],
      good: ['Close enough to fit, and I can live with the rest. A little looser than the drawing.'],
      loose: ["It's glass and nothing more. The measurements are off, and a cover that doesn't fit is no cover."],
      missed: ['The form is right. The extra request on the ticket was not met, and I wrote it down for a reason.'],
      cracked: [
        'A crack through the glass. It would run to the edge within a week, so I cannot use it.',
        'It cooled unevenly and split. Stress always finds its way out.',
      ],
      shattered: ['It broke in the cooling. A part that fails in the cooling would have failed in the shop.'],
      dropped: ['It came off the pipe too early. A good clockmaker never lets a part drop.'],
      burst: [
        'It burst. Too thin, too hasty, too much breath.',
        'The bubble gave out. Glass takes impatience no better than a spring does.',
      ],
      unfinished: ['The pipe is empty. I will put the movement away for the night.'],
    },
  },
  {
    id: 'pavel',
    name: 'Pavel Dragan',
    role: 'barber',
    lines: {
      great: ['Look at those stripes, they spin like they are alive. It goes straight above the mirror.'],
      good: ["Not bad, not bad. A touch off the drawing, but my customers will be looking at the stripes."],
      loose: ["It's glass and it has stripes, but it isn't my shape. My customers know what a barber's looks like."],
      missed: ["The shape is good, I'll give you that. There was one more thing on the ticket, and it didn't happen."],
      cracked: [
        'It cracked. I had a crack in my shop window for a year and it did nothing for business.',
        "A split right down the side. I've cut hair with better edges.",
      ],
      shattered: ['It broke into pieces. At least the stripes looked pretty on the floor.'],
      dropped: ["It fell off the pipe. I once dropped a razor and I'm still not over it."],
      burst: ['Pop. I thought it was my chair.', 'It burst. A bubble that loud should have its own radio show.'],
      unfinished: ["The pipe came back empty. I'll cut someone's hair while I wait."],
    },
  },
  {
    id: 'verrier',
    name: 'Madame Verrier',
    role: 'glass collector',
    lines: {
      great: ['Hold it to the window. No cords, no seams, no hurry in it. I will take it.'],
      good: ["Competent. A little short of what I asked for, but I've seen worse in museums."],
      loose: ['It is intact, which is a start. It is not the piece I ordered.'],
      missed: ['The form is correct. The condition I wrote on the ticket is not met, and I notice.'],
      cracked: [
        'A crack. I would see it from across the room, and so would everyone I show a carafe to.',
        "It cooled too fast and split. I've watched better glassblowers do it, so I won't offer sympathy.",
      ],
      shattered: ["It shattered. I'll take the pieces, if you don't mind, for the study."],
      dropped: ["It fell from the pipe. A piece that can't hold its own weight isn't a piece."],
      burst: ['It burst. I asked for a vessel, not a firework.', 'The bubble gave way. I would have liked to see the glass before it did.'],
      unfinished: ['Nothing came off the pipe. Patience is also a technique.'],
    },
  },
  {
    id: 'pia',
    name: 'Pia Alvarez',
    role: 'runs the bar on Anchor Street',
    lines: {
      great: ["That's gorgeous. It goes on the back bar where everyone can see it."],
      good: ["It'll pour. A bit different from the drawing, and I'll tell people that's the style."],
      loose: ["It's a vessel, I'll give it that. It isn't mine, and the regulars would ask."],
      missed: ["The shape's right and I love it. You missed something I asked for on the side."],
      cracked: [
        "Cracked. I can't pour wine into something that leaks.",
        "A split from top to bottom. I'd keep it for decoration, but I can't put anything in it.",
      ],
      shattered: ['It broke in the cooling. The last piece that did that became a table decoration.'],
      dropped: ['It fell off the pipe. Hold a bottle by the neck, always.'],
      burst: ['Bang. I thought somebody dropped a tray.', 'It burst. I once saw a keg do the same, and I am still cleaning.'],
      unfinished: ["Nothing off the pipe. The back bar can wait."],
    },
  },
  {
    id: 'aldous',
    name: 'Greta Aldous',
    role: 'runs a stall at the Christmas market',
    lines: {
      great: ["That's the one. I'm hanging it where the whole market can see it."],
      good: ["It will sell. It's a little off what I drew, and shoppers don't carry a ruler."],
      loose: ["It's whole, but it isn't what I ordered, and my customers will notice."],
      missed: ["The shape is right and I'm delighted. There was something else on the ticket, though, and it was missed."],
      cracked: [
        "Cracked. It would fall off the tree at the first draught.",
        "A crack across the whole thing. I couldn't hang it, let alone sell it.",
      ],
      shattered: ["It shattered. I'll sweep and we'll start again."],
      dropped: ['It fell off the pipe. Keep it turning and it will stay on.'],
      burst: ['It burst. Better now than on a branch.', 'One pop and it was gone. At least nobody was standing near the tree.'],
      unfinished: ['Nothing off the pipe. My stall stays bare until you are done.'],
    },
  },
  {
    id: 'lund',
    name: 'Sven Lund',
    role: 'church caretaker',
    lines: {
      great: ['That is lovely. It will catch the candlelight better than anything we own.'],
      good: ["It will do nicely. It's a little off the sketch, and the congregation will never know."],
      loose: ["It's whole, which is more than I can say for our roof. It isn't the piece I asked for, though."],
      missed: ['The shape is what I hoped for. I also asked for something else, and I do not see it.'],
      cracked: [
        "It's cracked. I'll say a prayer for the glass, but I can't hang it.",
        'A split in it. The church is draughty enough, and the next gust would finish it.',
      ],
      shattered: ["It came apart as it cooled. I'll keep the pieces for the children to look at."],
      dropped: ['The glass fell off the pipe. Let it turn, let it turn.'],
      burst: ['It burst. I jumped halfway to the roof.', 'Pop. The choir will want to know who did that.'],
      unfinished: ['Nothing off the pipe. The tree can wait.'],
    },
  },
  {
    id: 'kit',
    name: 'Kit Osei',
    role: 'science teacher',
    lines: {
      great: ["That's exactly what I wanted to show the class. They are going to want to touch it."],
      good: ["It'll work for the lesson. It's a bit off the drawing, which is a lesson too."],
      loose: ["It's whole, but it isn't what I asked for. I can't use it for the demonstration."],
      missed: ['The shape is good. I wrote one more thing on the ticket for the lesson, and it was not there.'],
      cracked: [
        'It cracked as it cooled. I can use that to explain stress, but I cannot hand it round.',
        'A crack. The class would love it, though I would rather they saw it whole.',
      ],
      shattered: ["It shattered. Somebody in the back row is going to say 'again'."],
      dropped: ['It fell off the pipe. A good lesson in gravity, if nothing else.'],
      burst: [
        'It burst. Thirty eight-year-olds would have cheered.',
        'Pop. That was the best part of the lesson, and I still do not have a piece to hand round.',
      ],
      unfinished: ["Nothing off the pipe. We'll try again tomorrow."],
    },
  },
  {
    id: 'jules',
    name: 'Jules Bernard',
    role: 'florist',
    lines: {
      great: ["It's lovely. The flowers will look better in it than they do on their own."],
      good: ["It will hold flowers. It's a little off the sketch, and the flowers won't mind."],
      loose: ["It's whole, but it isn't the shape I asked for, and flowers are particular."],
      missed: ['The shape is beautiful. I asked for something else as well, and I do not see it.'],
      cracked: [
        'It cracked. The water would be on the shelf by morning.',
        "A split down the side. I can't put flowers in something that leaks.",
      ],
      shattered: ["It broke while cooling. I'll put the pieces in a pot and plant something."],
      dropped: ['It slid off the pipe. Keep the glass turning when it is hot.'],
      burst: [
        'It burst, just when I thought it was going to open like a bloom.',
        'Pop. I felt that all the way to the stems.',
      ],
      unfinished: ['The pipe came back empty. The shop window stays bare for a day.'],
    },
  },
  {
    id: 'ferro',
    name: 'Old Ferro',
    role: 'gaffer of the shop',
    lines: {
      great: ["That's how it's done. Put it on the shelf, you have earned the spot."],
      good: ["Fair work. It isn't quite what the ticket says, and next time it will be."],
      loose: ['It is whole, which is the first rule. The shape comes with practice.'],
      missed: ['Right shape. Wrong on the side, and the side is half the job.'],
      cracked: [
        'It cracked while it cooled. Uneven walls do that, and everybody makes one once.',
        'A crack. The glass was telling you something about the walls, so listen.',
      ],
      shattered: ["It shattered in the cooling. That's the glass telling you the walls were uneven."],
      dropped: ["It fell off the pipe. Keep it turning when it's hot and it will stay with you."],
      burst: [
        'It burst. Thinner than the glass could stand, which is the other thing glass tells you.',
        'Pop. Steady your breath, and the glass will tell you when to stop.',
      ],
      unfinished: ['Nothing off the pipe. Pick it up and go again.'],
    },
  },
];

/** Lines for an order that came from another player, with {author} filled in. */
export const COMMUNITY_LINES: Lines = {
  great: ['u/{author} will be glad to see that one. It is as good as theirs, or better.'],
  good: ["That's near u/{author}'s piece. Not as near as they would like, but near."],
  loose: ["It's whole, but it isn't u/{author}'s piece. The shape is some way off."],
  missed: ['The shape is close to the one u/{author} sent in. One of the other conditions was missed.'],
  cracked: ['It cracked in the cooling. u/{author} got theirs through whole.', 'A crack. The piece u/{author} made had none.'],
  shattered: ['It shattered. u/{author} will have to watch the next one cool, and so will you.'],
  dropped: ['It fell off the pipe. u/{author} kept theirs on.'],
  burst: ['It burst. The walls were thinner than the glass could stand, and u/{author} knew where to stop.'],
  unfinished: ['Nothing came off the pipe. u/{author} is still waiting to see it.'],
};

/** Shown for a Free blow piece that came out whole: there is no customer, only the shop. */
export const FREE_WHOLE_LINES: readonly string[] = [
  "That one is worth keeping. Send it out as an order and see who can match it.",
  'Whole and yours. If you like it, put it on the shelf, or send it out for others to try.',
];

export const CUSTOMERS: readonly Customer[] = ENTRIES.map(({ id, name, role }) => ({ id, name, role }));

const BY_ID = new Map<CustomerId, Entry>(ENTRIES.map((e) => [e.id, e]));

/** The sender of a community order: the player who made the piece. */
export function communityCustomer(author: string | null): Customer {
  return { id: 'community', name: `u/${author ?? 'someone'}`, role: 'order from the community' };
}

export function customerById(id: CustomerId): Customer {
  const e = BY_ID.get(id);
  if (!e) return communityCustomer(null);
  return { id: e.id, name: e.name, role: e.role };
}

export function linesOf(id: CustomerId): Lines {
  if (id === 'community') return COMMUNITY_LINES;
  const e = BY_ID.get(id);
  if (!e) throw new Error(`Unknown customer: ${id}`);
  return e.lines;
}
