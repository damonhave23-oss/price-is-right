const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (v) => '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ord = (n) => { const v = n % 100; return n + (['th', 'st', 'nd', 'rd'][(v - 20) % 10] || ['th', 'st', 'nd', 'rd'][v] || 'th'); };
const HEAD = `<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;700&family=Playfair+Display:wght@700;900&display=swap" rel="stylesheet">`;
document.head.insertAdjacentHTML('beforeend', HEAD);
document.body.insertAdjacentHTML('afterbegin', `<header><svg viewBox="0 0 1200 100" preserveAspectRatio="xMidYMin slice" aria-hidden="true"><path d="M-20 18Q150 80 300 34T600 30T900 34T1220 24" fill="none" stroke="#123f27" stroke-width="30"/><path d="M-20 18Q150 80 300 34T600 30T900 34T1220 24" fill="none" stroke="#2f7a47" stroke-width="30" stroke-dasharray="3 7"/><circle cx="160" cy="68" r="17" fill="#a31228"/><circle cx="430" cy="60" r="17" fill="#d9b25a"/><polygon points="600,2 608,24 632,24 612,38 620,60 600,46 580,60 588,38 568,24 592,24" fill="#e8c76a"/><circle cx="800" cy="62" r="16" fill="#eadcb0"/><circle cx="1050" cy="56" r="17" fill="#a31228"/></svg><div class="k">The Christmas</div><div class="t">The Price is Right</div></header>`);

async function api(path, body, pw) {
  const r = await fetch('/api/' + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(pw ? { 'x-host-password': pw } : {}) }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Something went wrong. Try again.');
  return j;
}
// Live public state: game, teams, products, results. Realtime pushes + a 5s safety poll.
async function connect(onChange) {
  const cfg = await (await fetch('/api/config')).json();
  const sb = supabase.createClient(cfg.url, cfg.anon);
  const S = { game: {}, teams: [], products: [], results: [] };
  const banner = (m) => { let e = document.getElementById('loaderr'); if (!m) { if (e) e.remove(); return; } if (!e) { e = document.createElement('div'); e.id = 'loaderr'; e.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:50;background:#9c1c2c;color:#fff;padding:10px 14px;font-weight:700;text-align:center'; document.body.appendChild(e); } e.textContent = m; };
  const load = async () => {
    try {
      const rs = await Promise.all([sb.from('game').select('*').eq('id', 1).single(), sb.from('teams').select('id,name').order('created_at'), sb.from('products').select('*').order('round_no'), sb.from('results').select('*')]);
      const bad = rs.find((x) => x.error);
      banner(bad ? 'Can’t read game data: ' + bad.error.message : '');
      const [g, t, p, r] = rs;
      if (!bad) { S.game = g.data || {}; S.teams = t.data || []; S.products = p.data || []; S.results = r.data || []; }
      onChange(S);
    } catch (e) { banner('Connection problem: ' + (e.message || e)); }
  };
  let tm; const sched = () => { clearTimeout(tm); tm = setTimeout(load, 150); };
  await load();
  sb.channel('pir').on('postgres_changes', { event: '*', schema: 'public' }, sched).subscribe();
  setInterval(load, 2000);
  return S;
}
const product = (S) => S.products.find((x) => x.round_no === S.game.round_no) || { name: '', image_url: '' };
function board(S) {
  const m = {};
  S.teams.forEach((t) => (m[t.id] = { id: t.id, name: t.name, total: 0, wins: 0, last: 0 }));
  S.results.forEach((r) => { const x = m[r.team_id]; if (!x) return; x.total += Number(r.points); if (r.place === 1) x.wins++; if (r.round_no === S.game.round_no) x.last = Number(r.points); });
  const l = Object.values(m).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  let pv = null, rk = 0; l.forEach((x, i) => { if (x.total !== pv) { rk = i + 1; pv = x.total; } x.rank = rk; });
  return l;
}
function resultsTable(S) {
  const r = S.game.round_no, nm = {}; S.teams.forEach((t) => (nm[t.id] = t.name));
  const rows = S.results.filter((x) => x.round_no === r && nm[x.team_id]).sort((a, b) => (a.place ?? 99) - (b.place ?? 99) || nm[a.team_id].localeCompare(nm[b.team_id]));
  return `<div class="tt">Round ${r} Results &amp; Team Bids • ${esc(product(S).name)}</div><div class="tw"><table class="rt"><tr><th>Rank</th><th>Team Name</th><th>Dollar Guess</th><th>Product Price</th><th>Diff from Price</th><th>Points</th><th>Round Status</th></tr>${rows.map((x, i) => { const b = x.bid != null; return `<tr class="${b && x.place === 1 ? 'win' : ''} ${S.me === x.team_id ? 'me' : ''}"><td>${b ? ord(x.place) + (x.tie ? 'T' : '') : ord(i + 1)}</td><td>${esc(nm[x.team_id])}</td><td>${b ? money(x.bid) : '—'}</td><td>${money(S.game.revealed_price)}</td><td>${!b ? '—' : x.exact ? '$0.00' : (x.over ? '+' : '-') + money(x.diff)}</td><td>${Number(x.points)} pts</td><td>${!b ? 'No Bid' : x.exact ? 'Exact Price! 🎯' : x.over ? 'Over Price' : 'Under Price'}</td></tr>`; }).join('')}</table></div>`;
}
function boardTable(S) {
  const r = S.game.round_no;
  return `<div class="tt">Overall Leaderboard — After Round ${r}</div><div class="tw"><table class="rt"><tr><th>Rank</th><th>Team Name</th><th>Round ${r} Pts</th><th>Total Points</th><th>Rounds Won</th></tr>${board(S).map((x) => `<tr class="${x.rank === 1 ? 'win' : ''} ${S.me === x.id ? 'me' : ''}"><td>${ord(x.rank)}</td><td>${esc(x.name)}</td><td>${x.last} pts</td><td>${x.total} pts</td><td>${x.wins}</td></tr>`).join('')}</table></div>`;
}
function podium(S) {
  const b = board(S), h = [150, 200, 110], col = ['#c0c0c0', '#d4a017', '#b87333'];
  return `<h1 class="big">🎉 ${b[0] ? esc(b[0].name) : '—'} wins! 🎉</h1><div class="pod">${[1, 0, 2].map((i) => (b[i] ? `<div class="b" style="height:${h[i]}px;background:${col[i]}"><div style="font-size:1.6rem">${['🥇', '🥈', '🥉'][i]}</div>${esc(b[i].name)}<br>${b[i].total} pts</div>` : '')).join('')}</div><div class="card">${b.slice(3, 5).map((x, i) => `<h3>${i + 4}. ${esc(x.name)} — ${x.total} pts</h3>`).join('')}</div>`;
}
