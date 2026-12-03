// Price Is Right scoring. 15 pts for 1st, 14 for 2nd, ... (never below 0).
// Closest without going over wins; overs rank below every under (closer over ranks higher).
// Ties share the average of the places they occupy. Exact guess: +10 bonus, shared among exact ties.
const MAX = 15, BONUS = 10;
const cents = (v) => Math.round(Number(v) * 100);
function score(price, bids) {
  const P = cents(price);
  const k = (b) => { const a = cents(b.amount); return [a > P ? 1 : 0, Math.abs(P - a)]; };
  const a = [...bids].sort((x, y) => { const p = k(x), q = k(y); return p[0] - q[0] || p[1] - q[1]; });
  const out = [];
  let i = 0;
  while (i < a.length) {
    const ki = k(a[i]);
    let j = i;
    while (j < a.length && k(a[j])[0] === ki[0] && k(a[j])[1] === ki[1]) j++;
    const n = j - i;
    let sum = 0;
    for (let p = i; p < j; p++) sum += Math.max(0, MAX - p);
    const exact = ki[0] === 0 && ki[1] === 0;
    const pts = Math.round((sum / n + (exact ? BONUS / n : 0)) * 100) / 100;
    for (let p = i; p < j; p++)
      out.push({ team_id: a[p].team_id, bid: Number(a[p].amount), place: i + 1, tie: n > 1, over: ki[0] === 1, exact, diff: ki[1] / 100, points: pts });
    i = j;
  }
  return out;
}
module.exports = { score, MAX, BONUS };
