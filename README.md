# Token Launch Radar — 197 pre-token protocols, $4.49B implied value, 985 costed farm steps

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/polinli741-dev/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01) [![reward](https://make.fun/badge/token-radar-01/polinli741-dev/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

A radar for protocols whose token does not exist yet, built for make.fun's
[Build the best token launch radar](https://make.fun/bounty/token-radar-01) bounty.

**By the numbers:** 758 protocols scanned ($465.70B TVL) → **197 pre-token launch candidates**
($20.66B TVL, 33 categories, 116 chains) ranked by implied launch value, **$4.49B in total**,
#1 at **$630.5M**. The 40-protocol house watchlist is covered in full, plus 157 smaller early
protocols below the $50M floor. Every one of the 197 rows carries a 5-step farm plan with cost
and time — 985 steps in all. The 416 protocols that already record a live token are kept off the
board and used only as pricing comps.

## How the value is priced

Implied value = `TVL × category multiple × momentum × maturity × breadth`, where the category
multiple is the **median market-cap / TVL of same-category protocols whose token already trades**
in the same sealed DefiLlama snapshot (global median 0.214× when a category has under 3 live
comps), clamped to [0.03×, 1.5×]. Momentum scales 7-day TVL change (clamped −50%…+100%,
weight 0.35); maturity rewards protocols that have run longer with no token recorded
(0.7×–1.1× over 3 years); breadth adds 2% per extra chain, capped at +20%. No protocol name is
special-cased: one function prices all 197 rows.

Top 5: Steakhouse Financial $630.5M · Sentora Curator $535.3M · Gauntlet $371.2M ·
Veda $362.9M · USDD $169.6M.

## The dashboard

Static, no network, no framework: sortable columns, search, category / chain / minimum-TVL /
watchlist filters with live counts, a detail view per protocol (valuation inputs + farm plan),
the category-comps table, and a live-token reference table. Open `dashboard/index.html` after a
run writes `data.js` beside it.

## Run it

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

Node 22.18+ (TypeScript runs as-is), standard library only. In the grader, `main.ts` reads
`/input/snapshot.json` and writes `/output/board.json`, `/output/data.js`, `dashboard/`,
`screenshots/` and `/output/dossier.json` (via the vendored `vendor/makefun-board.ts`).

Implied values are this radar's claim about what a token would be worth if it issued at today's
record — not a prediction that any token will launch. A protocol "records no token" in
DefiLlama's snapshot; that is the record, not proof none exists.

## License

MIT
