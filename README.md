# DMARC Star Fighter

A free browser game that teaches DMARC in four chapters. You defend a fictional
domain, starbase.domain, by doing what you would do on a real one:

1. **Setup**: publish a DMARC record with `p=none` and a `rua` address.
2. **Alignment**: work out which senders are yours and align SPF or DKIM with the From domain.
3. **Enforcement**: raise the policy from `none` to `quarantine` to `reject`.
4. **Monitoring**: keep reading reports as senders change.

It takes about ten minutes and assumes you know nothing about email authentication.

**Play it:** https://palisadeemail.github.io/dmarc-starfighter/

Or play it on [palisade.email](https://www.palisade.email/games/dmarc-starfighter), which has the world leaderboard.

Made by [Palisade](https://www.palisade.email), which does this for real domains.
Want to see where your own domain stands? Run the free
[email security score](https://www.palisade.email/tools/email-security-score?utm_source=github&utm_medium=readme&utm_campaign=dmarc-starfighter).

## Run it locally

```bash
npm install
npm run dev
```

Then open the URL Vite prints. `npm run build` writes a static site to `dist/`.

## How this copy differs from the live game

The live game runs inside the palisade.email website. This repository is the same
game as a standalone static app:

- The world leaderboard, verified runs and share cards need the website's server,
  so they are switched off here. The game itself is complete and fully playable.
- Links to Palisade pages open on palisade.email.
- No analytics are sent.

## Layout

- `src/game/`: the game. `GameRuntime.ts` is the canvas engine, `GameClient.tsx`
  the React UI around it, `content.ts` the chapters and dialogue, `rules.ts` scoring.
- `src/shims/`: small stand-ins for the Next.js pieces the game used on the website.
- `public/games/dmarc-starfighter/`: sprites, backgrounds, portraits, audio and fonts.

## License

Code is MIT. Art, audio, characters and branding are all rights reserved. See [LICENSE](LICENSE).
