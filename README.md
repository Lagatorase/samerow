# samerow

One link for your concert group: pick a night, agree on seats, survive the ticket queue together, and see who owes what.

**Try it: [samerow.pages.dev](https://samerow.pages.dev)** (free, no app, no account)

![The front page](docs/front.png)

## Why

Buying concert tickets as a group usually happens in a chat. Nobody remembers who can make which night, four people queue without knowing what to buy, and two of them end up buying. samerow gives the group one shared page:

- **Before the sale:** everyone taps the nights they can make and sets a budget. samerow picks the night most people can make and drops seats that someone can't afford.
- **Ticket day:** a live board shows who is where in the queue. The first one in sees exactly which seats to buy and how many, plus the backup. One tap tells everyone else to stop.
- **After:** it splits the total, booking fees included, and shows each share in that person's own currency.

samerow does not sell tickets, resell them, use bots or skip queues.

## How it works

| Part | What it does |
|---|---|
| `src/plan.js` | All the rules: best night, seat order, who buys, who owes what. The server and the pages share this file, so they can't disagree. |
| `worker/index.js` | One small live room per group (a Cloudflare Durable Object). It keeps the group, handles one change at a time and pushes each change to everyone over a WebSocket. |
| `src/parts.js` | The screens. The front page draws its pictures with the same code, so they always match the app. |
| `src/reader/`, `src/poster.js` | Reads prices from a photo of the poster, on the person's own device. |

Why live rooms and not a page that keeps asking for news: during a sale samerow sits in a hidden tab, and browsers slow down hidden pages that check on a timer. A pushed message still gets through on computers. Phones can pause hidden tabs completely, so the app tells people to look before they pay.

## Privacy

Nicknames only, no emails or phone numbers. Anyone with a group's link can see and change that group. Groups are deleted 30 days after the last show. Poster photos never leave the device.

## Limits

- The poster reader has only been tested on simple posters I made myself. People check the prices before saving.
- Queue numbers are typed in by hand, because ticket sites don't share them.
- Exchange rates are a rough guide, not what a bank will charge.

## Run it yourself

Needs Node 22.

```
npm ci
npm run setup
npm run dev
npm test
```

With `npm run dev` running, `node tests/rooms.mjs http://localhost:8787` plays a whole ticket day with four people, including two of them buying at the same moment. `tests/hidden.mjs` checks that the "stop buying" alert reaches a tab hidden behind another one (Windows, with Edge or Chrome).

## Credits

The page layout is inspired by [DICE](https://dice.fm). The poster reader comes from my other project, [Labelkaki](https://github.com/Lagatorase/labelkaki). Licences of the parts are in [NOTICES.md](NOTICES.md).
