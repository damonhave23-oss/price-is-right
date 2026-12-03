const { db, send, isHost } = require('../lib/server');
const { score } = require('../lib/scoring');
const NEXT = { lobby: 'instructions', instructions: 'bidding', bidding: 'locked', locked: 'revealed', revealed: 'results', results: 'leaderboard' };
const ALL = '00000000-0000-0000-0000-000000000000';
module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  if (!isHost(req)) { await new Promise((r) => setTimeout(r, 600)); return send(res, 401, { error: 'Wrong password.' }); }
  const b = req.body || {}, s = db();
  const { data: g } = await s.from('game').select('*').eq('id', 1).single();
  const upd = (o) => s.from('game').update({ ...o, updated_at: new Date().toISOString() }).eq('id', 1);
  const countBids = async () => (await s.from('bids').select('id', { count: 'exact', head: true }).eq('round_no', g.round_no)).count || 0;
  try {
    switch (b.action) {
      case 'login': return send(res, 200, { ok: true });
      case 'state': {
        const [t, p, sec, bd] = await Promise.all([
          s.from('teams').select('id,name').order('created_at'), s.from('products').select('*').order('round_no'),
          s.from('secrets').select('*'), s.from('bids').select('team_id,amount').eq('round_no', g.round_no)]);
        return send(res, 200, { game: g, teams: t.data, products: p.data, prices: sec.data, bids: bd.data });
      }
      case 'saveProducts': {
        const items = (Array.isArray(b.items) ? b.items : []).slice(0, 10);
        const keep = [], drop = [];
        items.forEach((x, i) => {
          const n = String(x.name || '').trim().slice(0, 120), pr = Number(x.price);
          if (n && Number.isFinite(pr) && pr >= 0) keep.push({ round_no: i + 1, name: n, image_url: String(x.image_url || '').trim().slice(0, 500), price: Math.round(pr * 100) / 100 });
          else drop.push(i + 1);
        });
        if (keep.length !== keep[keep.length - 1]?.round_no) return send(res, 400, { error: 'Fill rounds in order with no gaps (name and price).' });
        if (drop.length) await s.from('products').delete().in('round_no', drop);
        if (keep.length) {
          await s.from('products').upsert(keep.map(({ round_no, name, image_url }) => ({ round_no, name, image_url })));
          await s.from('secrets').upsert(keep.map(({ round_no, price }) => ({ round_no, price })));
        }
        return send(res, 200, { ok: true });
      }
      case 'next': {
        const { count: total } = await s.from('products').select('round_no', { count: 'exact', head: true });
        const ph = g.phase;
        if (ph === 'final') return send(res, 400, { error: 'The game is over. Reset to play again.' });
        if (ph === 'instructions' && !total) return send(res, 400, { error: 'Add at least one product first.' });
        if (ph === 'instructions') await upd({ phase: 'bidding', round_no: 1, bid_count: 0, revealed_price: null });
        else if (ph === 'locked') {
          const { data: sec } = await s.from('secrets').select('price').eq('round_no', g.round_no).single();
          const price = Number(sec.price);
          const { data: bids } = await s.from('bids').select('team_id,amount').eq('round_no', g.round_no);
          const { data: teams } = await s.from('teams').select('id');
          const sc = score(price, bids.map((x) => ({ team_id: x.team_id, amount: Number(x.amount) })));
          const got = new Set(sc.map((x) => x.team_id));
          const rows = [...sc.map((x) => ({ round_no: g.round_no, ...x })),
            ...teams.filter((t) => !got.has(t.id)).map((t) => ({ round_no: g.round_no, team_id: t.id, bid: null, place: null, tie: false, over: false, exact: false, diff: null, points: 0 }))];
          await s.from('results').upsert(rows, { onConflict: 'round_no,team_id' });
          await upd({ phase: 'revealed', revealed_price: price });
        } else if (ph === 'leaderboard') {
          if (g.round_no >= total) await upd({ phase: 'final' });
          else await upd({ phase: 'bidding', round_no: g.round_no + 1, bid_count: 0, revealed_price: null });
        } else await upd({ phase: NEXT[ph] });
        return send(res, 200, { ok: true });
      }
      case 'removeTeam': {
        await s.from('teams').delete().eq('id', b.id);
        await upd({ bid_count: await countBids() });
        return send(res, 200, { ok: true });
      }
      case 'reset': {
        await s.from('results').delete().gte('round_no', 0);
        await s.from('bids').delete().gte('round_no', 0);
        if (b.clearTeams) await s.from('teams').delete().neq('id', ALL);
        await upd({ phase: 'lobby', round_no: 0, bid_count: 0, revealed_price: null, epoch: g.epoch + 1 });
        return send(res, 200, { ok: true });
      }
      default: return send(res, 400, { error: 'Unknown action.' });
    }
  } catch (e) { return send(res, 500, { error: 'Server error: ' + (e.message || e) }); }
};
