const { db, send } = require('../lib/server');
module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  const name = String((req.body || {}).name || '').trim().replace(/\s+/g, ' ').slice(0, 24);
  if (!name) return send(res, 400, { error: 'Enter a team name.' });
  const s = db();
  const { count } = await s.from('teams').select('id', { count: 'exact', head: true });
  if (count >= 15) return send(res, 409, { error: 'The game is full (15 teams).' });
  const { data, error } = await s.from('teams').insert({ name }).select('id').single();
  if (error) return send(res, 409, { error: error.code === '23505' ? 'That team name is taken.' : 'Could not join. Try again.' });
  const { data: t, error: e2 } = await s.from('team_tokens').insert({ team_id: data.id }).select('token').single();
  if (e2) return send(res, 500, { error: 'Could not join. Try again.' });
  send(res, 200, { id: data.id, token: t.token, name });
};
