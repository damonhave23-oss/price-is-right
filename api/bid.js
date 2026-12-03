const { db, send } = require('../lib/server');
module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  const { team_id, token, amount } = req.body || {};
  const amt = Math.round(Number(amount) * 100) / 100;
  if (!team_id || !token || !Number.isFinite(amt) || amt < 0 || amt > 1e9) return send(res, 400, { error: 'Enter a valid price.' });
  const s = db();
  const { data: tk } = await s.from('team_tokens').select('token').eq('team_id', team_id).maybeSingle();
  if (!tk || tk.token !== token) return send(res, 401, { error: 'Team not recognized. Rejoin the game.' });
  const { data: g } = await s.from('game').select('phase,round_no').eq('id', 1).single();
  if (g.phase !== 'bidding') return send(res, 409, { error: 'Bidding is closed.' });
  const { error } = await s.from('bids').insert({ team_id, round_no: g.round_no, amount: amt });
  if (error) return send(res, 409, { error: error.code === '23505' ? 'You already submitted a bid this round.' : 'Bidding is closed.' });
  const { count } = await s.from('bids').select('id', { count: 'exact', head: true }).eq('round_no', g.round_no);
  await s.from('game').update({ bid_count: count, updated_at: new Date().toISOString() }).eq('id', 1);
  send(res, 200, { ok: true, amount: amt });
};
