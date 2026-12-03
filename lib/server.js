const { createClient } = require('@supabase/supabase-js');
const crypto = require('crypto');
// Service-role client: server only. The key comes from env vars and never reaches the browser.
const db = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const send = (res, code, obj) => res.status(code).json(obj);
const H = (s) => crypto.createHash('sha256').update(String(s)).digest();
const isHost = (req) => !!process.env.HOST_PASSWORD && crypto.timingSafeEqual(H(req.headers['x-host-password'] || ''), H(process.env.HOST_PASSWORD));
module.exports = { db, send, isHost };
