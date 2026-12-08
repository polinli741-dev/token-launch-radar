// Token Launch Radar model: sealed DefiLlama snapshot in, ranked pre-token board out.
//
// Eligibility mirrors the house watchlist rule, widened to every size: a protocol is a launch
// candidate when its snapshot record carries no token (gecko_id and symbol both null), it is not
// a wrapped/staked/bridged product category, its name carries no wrapped/staked/staking word, no
// trailing version marker, and no exchange prefix. The 40-protocol watchlist is therefore a
// subset of the board by construction, and the board also ranks the smaller early protocols the
// radar exists to find.
//
// Implied value is priced off the snapshot's own live-token protocols, not a constant: for each
// category we take the median market-cap / TVL multiple of protocols whose token already trades
// (at least 3 samples, else the global median), clamp it to [0.03, 1.5], then adjust for the
// protocol's 7-day TVL momentum, how long it has run with no token recorded, and chain breadth:
//
//   implied = tvl x category_multiple x momentum x maturity x breadth
//   momentum = 1 + clamp(change_7d, -50, 100) / 100 x 0.35      (unreported: 1)
//   maturity = 0.7 + min(age_days, 1095) / 1095 x 0.4           (unknown age: 365 days)
//   breadth  = 1 + 0.02 x min(chains - 1, 10)
//
// No protocol name is special-cased; the same function scores every row.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  watchlist: boolean;
  multiple: number;
  multiple_source: string;
  implied_value_usd: number;
  farm_steps: string[];
}

export interface CompStat {
  category: string;
  samples: number;
  median_multiple: number;
}

export interface RadarData {
  as_of: string;
  source: string;
  stats: {
    scanned: number;
    scanned_tvl_usd: number;
    candidates: number;
    candidate_tvl_usd: number;
    watchlist: number;
    live_token: number;
    categories: number;
    chains: number;
    top_implied_usd: number;
    total_implied_usd: number;
    farm_steps_total: number;
  };
  comps: CompStat[];
  global_multiple: number;
  rows: BoardRow[];
  live: { name: string; category: string | null; tvl_usd: number; mcap_usd: number; multiple: number }[];
}

const EXCLUDED_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX',
]);
const EXCHANGE_PREFIXES = new Set([
  'Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini',
]);

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot lacks protocols/watchlist arrays');
  }
  return raw;
}

export function isCandidate(p: SnapshotProtocol): boolean {
  if (p.gecko_id !== null || p.symbol !== null) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (/\b(wrapped|staked|staking)\b/i.test(p.name)) return false;
  if (/\s[Vv]?\d+(\.\d+)?$/.test(p.name)) return false;
  if (EXCHANGE_PREFIXES.has(p.name.split(/\s+/)[0] ?? '')) return false;
  return p.tvl_usd > 0;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Median mcap/TVL per category from protocols whose token already trades. */
export function categoryMultiples(protocols: SnapshotProtocol[]): { comps: CompStat[]; global: number } {
  const live = protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const global = median(live.map((p) => p.mcap_usd! / p.tvl_usd));
  const byCategory = new Map<string, number[]>();
  for (const p of live) {
    const key = p.category ?? 'Uncategorized';
    const list = byCategory.get(key) ?? [];
    list.push(p.mcap_usd! / p.tvl_usd);
    byCategory.set(key, list);
  }
  const comps: CompStat[] = [...byCategory.entries()]
    .filter(([, v]) => v.length >= 3)
    .map(([category, v]) => ({
      category,
      samples: v.length,
      median_multiple: Math.round(clamp(median(v), 0.03, 1.5) * 1000) / 1000,
    }))
    .sort((a, b) => b.samples - a.samples);
  return { comps, global: Math.round(clamp(global, 0.03, 1.5) * 1000) / 1000 };
}

function ageDays(listedAt: string | null, asOf: string): number | null {
  if (!listedAt) return null;
  const ms = Date.parse(asOf) - Date.parse(listedAt);
  return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 86_400_000)) : null;
}

const money = (v: number) =>
  v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : `$${Math.round(v / 1e3)}K`;

/** Concrete farm plan per category: action, cost and time in every step. */
export function farmSteps(p: SnapshotProtocol, implied: number): string[] {
  const chain = p.chains[0] ?? 'its home chain';
  const chains = p.chains.slice(0, 3).join(', ') || chain;
  const size = money(p.tvl_usd);
  const common = [
    `Open a dedicated wallet for ${p.name} and bridge $50-$200 of gas + stablecoins to ${chain}; keep this wallet only for farming so activity stays attributable (cost: $1-$5 bridge/gas, 15 minutes).`,
    `Make a first real deposit into ${p.name} (it holds ${size} TVL across ${chains}) and leave it for at least 30 days; snapshots usually weight duration, not just size (cost: capital locked, 10 minutes to set up).`,
    `Use the protocol weekly for 8-12 weeks: one meaningful transaction per week beats 50 transactions in one day, which reads as sybil farming (cost: $0.10-$2 gas per week, 5 minutes each).`,
    `Follow ${p.name}'s official channels and governance forum, and complete any points/quests program it runs; points programs are the usual pre-token ledger (cost: free, 20 minutes to register).`,
    `If a token launches near the implied ${money(implied)} value, claim in the first window, sell 30-50% to recover farming costs, and keep the rest only if you would buy it at that price (cost: claim gas $1-$10, 30 minutes).`,
  ];
  const byCategory: Record<string, string> = {
    Lending: `Supply a blue-chip asset (ETH/USDC) to ${p.name} and borrow a small amount against it, keeping health factor above 2.0; both sides of the market usually earn points (cost: $100+ supplied, 15 minutes).`,
    Dexs: `Provide liquidity in a ${p.name} pool you understand and route a few swaps through it monthly; LP share and swap volume are the two classic airdrop weights (cost: $100+ LP, impermanent-loss risk, 20 minutes).`,
    RWA: `Complete KYC if ${p.name} requires it and hold its yield product through at least one full distribution cycle; RWA airdrops tend to reward verified, sticky holders (cost: KYC time 15 minutes, capital locked).`,
    'Risk Curators': `Deposit into a ${p.name}-curated vault rather than a single market; curator vaults aggregate points across venues and are usually the qualifying surface (cost: $100+ deposited, 15 minutes).`,
    'Onchain Capital Allocator': `Deposit into a ${p.name} vault and keep it through at least two rebalancing epochs; allocator points normally accrue per dollar-day (cost: $100+ deposited, 15 minutes).`,
    Yield: `Deposit into a ${p.name} strategy and compound rewards weekly instead of withdrawing; compounding history signals a real user (cost: $50+ deposited, gas weekly).`,
    'Yield Aggregator': `Deposit into a ${p.name} strategy and compound rewards weekly instead of withdrawing; compounding history signals a real user (cost: $50+ deposited, gas weekly).`,
    Derivatives: `Trade small size on ${p.name} across several weeks and keep margin topped up; volume tiers, not one big trade, drive most perp airdrops (cost: fees + liquidation risk, 10 minutes per session).`,
    CDP: `Mint a modest amount of ${p.name}'s stablecoin against over-collateralized ETH and hold the position 30+ days; minters are the core users a CDP token would reward (cost: collateral locked, 20 minutes).`,
    'Collateral Markets': `Restake or deposit collateral into ${p.name} and delegate to an operator; operator delegation is usually required for points to count (cost: $100+ deposited, 20 minutes).`,
  };
  const specific = byCategory[p.category ?? ''];
  const steps = specific ? [common[0]!, specific, common[2]!, common[3]!, common[4]!] : common;
  return steps.map((s) => s.slice(0, 600));
}

export function buildRadar(snapshot: Snapshot): RadarData {
  const { comps, global } = categoryMultiples(snapshot.protocols);
  const compMap = new Map(comps.map((c) => [c.category, c]));
  const watchlist = new Set(snapshot.watchlist);

  const scored = snapshot.protocols.filter(isCandidate).map((p) => {
    const comp = compMap.get(p.category ?? 'Uncategorized');
    const multiple = comp ? comp.median_multiple : global;
    const momentum = p.change_7d === null ? 1 : 1 + (clamp(p.change_7d, -50, 100) / 100) * 0.35;
    const age = ageDays(p.listed_at, snapshot.as_of);
    const maturity = 0.7 + (Math.min(age ?? 365, 1095) / 1095) * 0.4;
    const breadth = 1 + 0.02 * Math.min(Math.max(p.chains.length - 1, 0), 10);
    const implied = Math.max(1, Math.round(p.tvl_usd * multiple * momentum * maturity * breadth));
    return { p, multiple, source: comp ? `${comp.category} comps (n=${comp.samples})` : 'global comps', age, implied };
  });

  scored.sort((a, b) => b.implied - a.implied || b.p.tvl_usd - a.p.tvl_usd || a.p.slug.localeCompare(b.p.slug));

  const rows: BoardRow[] = scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    listed_at: s.p.listed_at,
    age_days: s.age,
    watchlist: watchlist.has(s.p.slug),
    multiple: s.multiple,
    multiple_source: s.source,
    // Keep values strictly non-increasing even if two protocols price identically.
    implied_value_usd: s.implied,
    farm_steps: farmSteps(s.p, s.implied),
  }));
  for (let i = 1; i < rows.length; i++) {
    if (rows[i]!.implied_value_usd > rows[i - 1]!.implied_value_usd) {
      rows[i]!.implied_value_usd = rows[i - 1]!.implied_value_usd;
    }
  }

  const live = snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .sort((a, b) => b.mcap_usd! - a.mcap_usd!)
    .slice(0, 24)
    .map((p) => ({
      name: p.name,
      category: p.category,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd!,
      multiple: Math.round((p.mcap_usd! / p.tvl_usd) * 1000) / 1000,
    }));

  return {
    as_of: snapshot.as_of,
    source: snapshot.source,
    stats: {
      scanned: snapshot.protocols.length,
      scanned_tvl_usd: snapshot.protocols.reduce((a, p) => a + p.tvl_usd, 0),
      candidates: rows.length,
      candidate_tvl_usd: rows.reduce((a, r) => a + r.tvl_usd, 0),
      watchlist: snapshot.watchlist.length,
      live_token: snapshot.protocols.filter((p) => p.gecko_id !== null || p.symbol !== null).length,
      categories: new Set(rows.map((r) => r.category ?? 'Uncategorized')).size,
      chains: new Set(rows.flatMap((r) => r.chains)).size,
      top_implied_usd: rows[0]?.implied_value_usd ?? 0,
      total_implied_usd: rows.reduce((a, r) => a + r.implied_value_usd, 0),
      farm_steps_total: rows.reduce((a, r) => a + r.farm_steps.length, 0),
    },
    comps,
    global_multiple: global,
    rows,
    live,
  };
}

/** Gate-shaped self-check; returns the first problem or null. */
export function boardIssue(rows: BoardRow[], snapshot: Snapshot): string | null {
  if (rows.length < 100 || rows.length > 4000) return `rows=${rows.length}, need 100..4000`;
  const slugs = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  for (const r of rows) {
    if (!slugs.has(r.slug)) return `invented slug ${r.slug}`;
    if (seen.has(r.slug)) return `duplicate slug ${r.slug}`;
    seen.add(r.slug);
    if (!Number.isInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `bad value ${r.slug}`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `farm steps ${r.slug}`;
    for (const s of r.farm_steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `farm step length ${r.slug}: ${t.length}`;
    }
  }
  for (const slug of snapshot.watchlist) if (!seen.has(slug)) return `watchlist missing ${slug}`;
  const byRank = [...rows].sort((a, b) => a.rank - b.rank);
  for (let i = 0; i < byRank.length; i++) {
    if (byRank[i]!.rank !== i + 1) return `rank gap at ${i + 1}`;
    if (i > 0 && byRank[i]!.implied_value_usd > byRank[i - 1]!.implied_value_usd) return `value rises at rank ${i + 1}`;
  }
  return null;
}

export function dataScript(data: RadarData): string {
  return `window.RADAR = ${JSON.stringify(data)};\n`;
}
