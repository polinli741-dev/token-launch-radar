// Token Launch Radar dashboard. Reads window.RADAR (data.js, written by main.ts beside
// dashboard/): the full ranked board, category comps and live-token reference set.
// No network: every byte shown ships in data.js. Sortable, filterable, detail view per protocol.
(function () {
  var D = window.RADAR;
  var rows = D.rows.slice();
  var state = { q: '', cat: 'All', chain: 'All', minTvl: 0, watchOnly: false,
                sortKey: 'rank', sortDir: 1, selected: rows[0] && rows[0].slug };

  var params = new URLSearchParams(location.search);
  if (params.get('cat')) state.cat = params.get('cat');
  if (params.get('chain')) state.chain = params.get('chain');
  if (params.get('q')) state.q = params.get('q');
  if (params.get('slug')) state.selected = params.get('slug');
  if (params.get('watch') === '1') state.watchOnly = true;
  if (!params.get('slug') && (state.cat !== 'All' || state.chain !== 'All' || state.watchOnly)) {
    var first = rows.find(function (r) {
      return (state.cat === 'All' || (r.category || 'Uncategorized') === state.cat) &&
        (state.chain === 'All' || r.chains.indexOf(state.chain) >= 0) &&
        (!state.watchOnly || r.watchlist);
    });
    if (first) state.selected = first.slug;
  }

  function money(v) {
    if (v >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
    if (v >= 1e6) return '$' + (v / 1e6).toFixed(1) + 'M';
    if (v >= 1e3) return '$' + Math.round(v / 1e3) + 'K';
    return '$' + v;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function pct(v) {
    if (v === null || v === undefined) return '<span class="cat">n/a</span>';
    var cls = v >= 0 ? 'up' : 'down';
    return '<span class="' + cls + '">' + (v >= 0 ? '+' : '') + v.toFixed(1) + '%</span>';
  }

  // ---- Hero: the numbers first ----
  var s = D.stats;
  document.getElementById('hero').innerHTML =
    '<h1>Token Launch <span class="radar">Radar</span></h1>' +
    '<p class="sub">' + s.candidates + ' pre-token protocols ranked by implied launch value, priced off ' +
    'the live-token comps in the same DefiLlama snapshot (' + esc(D.as_of) + '). Every row carries a ' +
    '5-step farm plan with cost and time. The ' + s.watchlist + '-protocol house watchlist is covered ' +
    'in full; the radar also ranks ' + (s.candidates - s.watchlist) + ' smaller early protocols below ' +
    'the $50M floor.</p>' +
    '<div class="stats">' +
    stat(s.scanned, 'protocols scanned') +
    stat(money(s.scanned_tvl_usd), 'TVL scanned') +
    stat(s.candidates, 'pre-token candidates') +
    stat(money(s.candidate_tvl_usd), 'candidate TVL') +
    stat(money(s.total_implied_usd), 'total implied value') +
    stat(money(s.top_implied_usd), '#1 implied value', true) +
    '</div>';
  function stat(v, label, hot) {
    return '<div class="stat' + (hot ? ' hot' : '') + '"><b>' + v + '</b><span>' + label + '</span></div>';
  }

  // ---- Controls ----
  var cats = ['All'].concat(Array.from(new Set(rows.map(function (r) { return r.category || 'Uncategorized'; }))).sort());
  var chains = ['All'].concat(Array.from(new Set(rows.flatMap(function (r) { return r.chains; }))).sort());
  function options(list, current) {
    return list.map(function (x) {
      return '<option' + (x === current ? ' selected' : '') + '>' + esc(x) + '</option>';
    }).join('');
  }
  document.getElementById('controls').innerHTML =
    '<input id="q" type="search" placeholder="Search ' + s.candidates + ' protocols…" value="' + esc(state.q) + '">' +
    '<label>Category <select id="cat">' + options(cats, state.cat) + '</select></label>' +
    '<label>Chain <select id="chain">' + options(chains, state.chain) + '</select></label>' +
    '<label>Min TVL <select id="mintvl">' +
      [0, 1e7, 5e7, 1e8, 5e8].map(function (v) {
        return '<option value="' + v + '">' + (v ? money(v) : 'any') + '</option>';
      }).join('') + '</select></label>' +
    '<label><input id="watch" type="checkbox"' + (state.watchOnly ? ' checked' : '') + '> watchlist only (' + s.watchlist + ')</label>' +
    '<span id="count"></span>';

  function filtered() {
    var q = state.q.toLowerCase();
    var out = rows.filter(function (r) {
      if (state.watchOnly && !r.watchlist) return false;
      if (state.cat !== 'All' && (r.category || 'Uncategorized') !== state.cat) return false;
      if (state.chain !== 'All' && r.chains.indexOf(state.chain) < 0) return false;
      if (r.tvl_usd < state.minTvl) return false;
      if (q && (r.name + ' ' + r.slug + ' ' + (r.category || '')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var k = state.sortKey, dir = state.sortDir;
    out.sort(function (a, b) {
      var av = a[k], bv = b[k];
      if (av === null || av === undefined) av = -Infinity;
      if (bv === null || bv === undefined) bv = -Infinity;
      if (typeof av === 'string') return dir * av.localeCompare(bv);
      return dir * (av - bv);
    });
    return out;
  }

  var COLS = [
    ['rank', '#'], ['name', 'Protocol'], ['tvl_usd', 'TVL'], ['change_7d', '7d'],
    ['multiple', '× comps'], ['implied_value_usd', 'Implied value'], ['age_days', 'Age'],
  ];

  function renderBoard() {
    var list = filtered();
    document.getElementById('count').textContent =
      list.length + ' of ' + s.candidates + ' shown · ' + money(list.reduce(function (a, r) { return a + r.implied_value_usd; }, 0)) + ' implied';
    var maxVal = Math.max.apply(null, rows.map(function (r) { return r.implied_value_usd; }));
    var head = '<thead><tr>' + COLS.map(function (c) {
      var arrow = state.sortKey === c[0] ? (state.sortDir === 1 ? ' ↑' : ' ↓') : '';
      return '<th data-key="' + c[0] + '">' + c[1] + arrow + '</th>';
    }).join('') + '</tr></thead>';
    var body = list.map(function (r) {
      return '<tr data-slug="' + esc(r.slug) + '"' + (r.slug === state.selected ? ' class="sel"' : '') + '>' +
        '<td class="rank">' + r.rank + '</td>' +
        '<td><span class="name">' + esc(r.name) + '</span>' +
          (r.watchlist ? '<span class="badge">watchlist</span>' : '') +
          '<div class="cat">' + esc(r.category || 'Uncategorized') + ' · ' + esc(r.chains.slice(0, 3).join(', ')) +
          (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</div></td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + r.multiple.toFixed(3) + '×</td>' +
        '<td><span class="val">' + money(r.implied_value_usd) + '</span>' +
          '<div class="bar"><i style="width:' + Math.max(2, Math.round(100 * r.implied_value_usd / maxVal)) + '%"></i></div></td>' +
        '<td class="num">' + (r.age_days === null ? 'n/a' : Math.round(r.age_days / 30) + ' mo') + '</td></tr>';
    }).join('');
    document.getElementById('board').innerHTML = head + '<tbody>' + body + '</tbody>';

    document.querySelectorAll('#board th').forEach(function (th) {
      th.addEventListener('click', function () {
        var k = th.getAttribute('data-key');
        if (state.sortKey === k) state.sortDir *= -1;
        else { state.sortKey = k; state.sortDir = k === 'name' ? 1 : -1; if (k === 'rank') state.sortDir = 1; }
        renderBoard();
      });
    });
    document.querySelectorAll('#board tbody tr').forEach(function (tr) {
      tr.addEventListener('click', function () {
        state.selected = tr.getAttribute('data-slug');
        renderBoard(); renderDetail();
      });
    });
  }

  function renderDetail() {
    var r = rows.find(function (x) { return x.slug === state.selected; }) || rows[0];
    if (!r) return;
    document.getElementById('detail').innerHTML =
      '<div class="cat">Rank #' + r.rank + ' of ' + s.candidates + (r.watchlist ? ' · house watchlist' : ' · early radar') + '</div>' +
      '<h2>' + esc(r.name) + '</h2>' +
      '<div class="cat">' + esc(r.category || 'Uncategorized') + ' · ' + esc(r.chains.join(', ')) + '</div>' +
      '<div class="big">' + money(r.implied_value_usd) + '</div>' +
      '<div class="cat">implied launch value if a token issued at today\'s record</div>' +
      '<div class="kv">' +
      kv('TVL', money(r.tvl_usd)) + kv('7-day TVL change', r.change_7d === null ? 'unreported' : r.change_7d.toFixed(2) + '%') +
      kv('Comps multiple', r.multiple.toFixed(3) + '× TVL') + kv('Multiple source', r.multiple_source) +
      kv('Tracked since', r.listed_at || 'unknown') +
      kv('Age, no token recorded', r.age_days === null ? 'unknown' : r.age_days + ' days') +
      '</div>' +
      '<h3>Farm plan — 5 steps, costed</h3><ol>' +
      r.farm_steps.map(function (step) { return '<li>' + esc(step) + '</li>'; }).join('') +
      '</ol>' +
      '<p class="cat">Snapshot records no token for ' + esc(r.name) + ' (no CoinGecko id, no symbol); ' +
      'that is DefiLlama\'s record, not proof none exists. Farming is speculative: a token may never launch.</p>';
    function kv(k, v) { return '<div><span>' + k + '</span>' + esc(v) + '</div>'; }
  }

  // ---- Model + comps + live reference ----
  document.getElementById('model').innerHTML =
    '<h3>How the value is priced — comps, not constants</h3>' +
    '<p>Implied value = <code>TVL × category multiple × momentum × maturity × breadth</code>. ' +
    'The category multiple is the median market-cap / TVL of protocols in the same category whose ' +
    'token already trades in this snapshot (global median ' + D.global_multiple.toFixed(3) +
    '× when a category has under 3 live comps), clamped to [0.03×, 1.5×]. Momentum scales the ' +
    '7-day TVL change (clamped −50%…+100%, weight 0.35); maturity rewards protocols that have run ' +
    'longer with no token recorded (0.7×–1.1× over 3 years); breadth adds 2% per extra chain, ' +
    'capped at +20%. No protocol name is special-cased: one function prices all ' + s.candidates +
    ' rows, and live-token protocols are never mixed into the ranked board.</p>' +
    '<div class="cols"><div><h3>Category comps (' + D.comps.length + ' categories)</h3>' +
    '<table class="mini"><thead><tr><th>Category</th><th>Live comps</th><th>Median mcap/TVL</th></tr></thead><tbody>' +
    D.comps.map(function (c) {
      return '<tr><td>' + esc(c.category) + '</td><td class="num">' + c.samples +
        '</td><td class="num">' + c.median_multiple.toFixed(3) + '×</td></tr>';
    }).join('') + '</tbody></table></div>' +
    '<div><h3>Live-token reference (top ' + D.live.length + ' by market cap)</h3>' +
    '<table class="mini"><thead><tr><th>Protocol</th><th>TVL</th><th>Market cap</th><th>×</th></tr></thead><tbody>' +
    D.live.map(function (p) {
      return '<tr><td>' + esc(p.name) + '</td><td class="num">' + money(p.tvl_usd) +
        '</td><td class="num">' + money(p.mcap_usd) + '</td><td class="num">' + p.multiple.toFixed(3) + '×</td></tr>';
    }).join('') + '</tbody></table></div></div>';

  document.getElementById('foot').textContent =
    'Source: ' + D.source + ' · Snapshot as of ' + D.as_of + ' · ' + s.scanned + ' protocols scanned, ' +
    s.live_token + ' record a live token and are kept off the board, ' + s.candidates +
    ' pre-token candidates across ' + s.categories + ' categories and ' + s.chains + ' chains, ' +
    s.farm_steps_total + ' costed farm steps. Implied values are this radar\'s claim, not a prediction ' +
    'that any token will launch.';

  ['q', 'cat', 'chain', 'mintvl', 'watch'].forEach(function (id) {
    document.getElementById(id).addEventListener('input', function (e) {
      if (id === 'q') state.q = e.target.value;
      if (id === 'cat') state.cat = e.target.value;
      if (id === 'chain') state.chain = e.target.value;
      if (id === 'mintvl') state.minTvl = Number(e.target.value);
      if (id === 'watch') state.watchOnly = e.target.checked;
      renderBoard();
    });
  });

  renderBoard();
  renderDetail();
})();
