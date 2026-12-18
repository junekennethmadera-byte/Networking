const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { URL } = require('node:url');
const { DatabaseSync } = require('node:sqlite');

const PORT = Number(process.env.PORT || 3000);
const PORTAL_MODE = process.env.PORTAL_MODE === 'staff' ? 'staff' : 'requester';
const LOCAL_MODE = process.env.LOCAL_MODE === 'true';
const PORTAL_ENTRY = PORTAL_MODE === 'staff' ? '/staff.html' : '/requester.html';
const ROOT = __dirname;
const PUBLIC_ROOT = path.join(ROOT, 'public');
const DATABASE_ROOT = path.join(ROOT, 'database');
const LOCAL_FILES_ROOT = path.join(DATABASE_ROOT, 'local-files');
fs.mkdirSync(DATABASE_ROOT, {recursive: true});
fs.mkdirSync(LOCAL_FILES_ROOT, {recursive: true});
const db = new DatabaseSync(path.join(DATABASE_ROOT, 'liquidation.db'));

for (const column of [
  'finsec_approved_at TEXT',
  'approved_by_finsec TEXT',
  'disbursed_at TEXT',
  'liquidation_deadline TEXT',
  'liquidated_at TEXT'
]) {
  try { db.exec(`ALTER TABLE cash_advance_requests ADD COLUMN ${column}`); } catch { /* Existing databases already have the column. */ }
}

db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('Requester','FinSec','Treasurer')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE UNIQUE INDEX IF NOT EXISTS one_finsec ON users(role) WHERE role = 'FinSec';
  CREATE UNIQUE INDEX IF NOT EXISTS one_treasurer ON users(role) WHERE role = 'Treasurer';
  CREATE TABLE IF NOT EXISTS cash_advance_requests (
    id TEXT PRIMARY KEY,
    reference_no TEXT NOT NULL UNIQUE,
    requester_id TEXT NOT NULL REFERENCES users(id),
    requester_name TEXT NOT NULL,
    requester_email TEXT NOT NULL,
    position TEXT,
    account_title TEXT NOT NULL,
    account_title_other TEXT,
    particulars TEXT NOT NULL,
    particulars_other TEXT,
    amount REAL NOT NULL CHECK (amount > 0),
    needed_by TEXT,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'pending_finsec_approval',
    submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS liquidations (
    id TEXT PRIMARY KEY,
    cash_advance_id TEXT NOT NULL REFERENCES cash_advance_requests(id) ON DELETE CASCADE,
    submitted_by TEXT NOT NULL REFERENCES users(id),
    total_liquidated_amount REAL NOT NULL CHECK (total_liquidated_amount >= 0),
    remarks TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    approved_by_finsec TEXT,
    approved_at TEXT,
    submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS liquidation_files (
    id TEXT PRIMARY KEY,
    liquidation_id TEXT NOT NULL REFERENCES liquidations(id) ON DELETE CASCADE,
    file_name TEXT NOT NULL,
    storage_path TEXT NOT NULL UNIQUE,
    file_type TEXT,
    uploaded_by TEXT NOT NULL REFERENCES users(id),
    uploaded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id),
    action TEXT NOT NULL,
    entity_type TEXT,
    entity_id TEXT,
    metadata TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

const json = (res, status, data) => {
  res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*'});
  res.end(JSON.stringify(data));
};
const body = req => new Promise((resolve, reject) => {
  let raw = ''; req.on('data', chunk => { raw += chunk; });
  req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(new Error('Invalid JSON')); } });
});
const hash = password => crypto.scryptSync(password, process.env.PASSWORD_SALT || 'liquidation-flow-local-salt', 32).toString('hex');
const id = () => crypto.randomUUID();
const safeUser = row => ({id: row.id, name: row.name, email: row.email, role: row.role, created_at: row.created_at});
const nextReference = () => {
  const row = db.prepare("SELECT COUNT(*) AS total FROM cash_advance_requests").get();
  return `CA-${String(Number(row.total) + 1).padStart(5, '0')}`;
};
const localProfile = row => row ? ({
  id: row.id,
  full_name: row.name,
  name: row.name,
  email: row.email,
  role: String(row.role || 'Requester').toLowerCase().replace('financial secretary', 'finsec'),
  is_active: true,
  created_at: row.created_at
}) : null;
const localData = userId => ({
  requests: db.prepare('SELECT * FROM cash_advance_requests ORDER BY submitted_at DESC').all(),
  liquidations: db.prepare('SELECT * FROM liquidations ORDER BY submitted_at DESC').all(),
  liquidationFiles: db.prepare('SELECT id, liquidation_id, file_name, storage_path FROM liquidation_files ORDER BY uploaded_at DESC').all(),
  activity: db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 8').all()
});
const localLog = (userId, action, entityType, entityId, metadata = {}) => {
  db.prepare('INSERT INTO audit_logs (id,user_id,action,entity_type,entity_id,metadata) VALUES (?,?,?,?,?,?)')
    .run(id(), userId || null, action, entityType || null, entityId || null, JSON.stringify(metadata));
};

async function api(req, res, url) {
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if (req.method === 'GET' && url.pathname === '/api/health') return json(res, 200, {ok: true, database: 'sqlite'});

  if (url.pathname.startsWith('/api/local/')) {
    try {
      if (req.method === 'POST' && url.pathname === '/api/local/auth/register') {
        const data = await body(req);
        if (!data.name || !data.email || !data.password) return json(res, 400, {error: 'Name, email, and password are required.'});
        if (String(data.password).length < 6) return json(res, 400, {error: 'Password must be at least 6 characters.'});
        const email = String(data.email).trim().toLowerCase();
        if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) return json(res, 409, {error: 'Email is already registered locally.'});
        const user = {id: id(), name: String(data.name).trim(), email, password_hash: hash(String(data.password)), role: 'Requester'};
        db.prepare('INSERT INTO users (id,name,email,password_hash,role) VALUES (?,?,?,?,?)').run(user.id, user.name, user.email, user.password_hash, user.role);
        localLog(user.id, 'Local requester account created', 'user', user.id);
        return json(res, 201, {user: localProfile(user)});
      }

      if (req.method === 'POST' && url.pathname === '/api/local/auth/login') {
        const data = await body(req);
        const user = db.prepare('SELECT * FROM users WHERE email = ?').get(String(data.email || '').trim().toLowerCase());
        if (!user || user.password_hash !== hash(String(data.password || ''))) return json(res, 401, {error: 'Login failed: invalid local credentials.'});
        return json(res, 200, {user: localProfile(user)});
      }

      const userId = url.searchParams.get('user_id');
      if (req.method === 'GET' && url.pathname === '/api/local/profile') {
        const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
        if (!user) return json(res, 404, {error: 'Local user not found.'});
        return json(res, 200, localProfile(user));
      }
      if (req.method === 'GET' && url.pathname === '/api/local/data') return json(res, 200, localData(userId));

      if (req.method === 'POST' && url.pathname === '/api/local/requests') {
        const data = await body(req);
        const requester = db.prepare('SELECT * FROM users WHERE id = ?').get(data.requester_id);
        if (!requester || localProfile(requester).role !== 'requester') return json(res, 403, {error: 'Only a local Requester account can submit a request.'});
        if (!data.requester_id || !data.requester_name || !data.requester_email || !data.account_title || !data.amount) return json(res, 400, {error: 'Required request fields are missing.'});
        const request = {
          id: data.id || id(), reference_no: data.reference_no || nextReference(), requester_id: data.requester_id,
          requester_name: data.requester_name, requester_email: data.requester_email, position: data.position || '',
          account_title: data.account_title, account_title_other: data.account_title_other || '',
          particulars: Array.isArray(data.particulars) ? JSON.stringify(data.particulars) : String(data.particulars || '[]'),
          particulars_other: data.particulars_other || '', amount: Number(data.amount), needed_by: data.needed_by || '',
          notes: data.notes || '', status: 'pending_finsec_approval'
        };
        db.prepare(`INSERT INTO cash_advance_requests (id,reference_no,requester_id,requester_name,requester_email,position,account_title,account_title_other,particulars,particulars_other,amount,needed_by,notes,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(request.id, request.reference_no, request.requester_id, request.requester_name, request.requester_email, request.position, request.account_title, request.account_title_other, request.particulars, request.particulars_other, request.amount, request.needed_by, request.notes, request.status);
        localLog(request.requester_id, 'Local cash advance submitted: ' + request.reference_no, 'cash_advance', request.id);
        return json(res, 201, {request, message: 'Cash advance saved on the local server.'});
      }

      if (req.method === 'POST' && url.pathname === '/api/local/workflow') {
        const data = await body(req);
        const r = db.prepare('SELECT * FROM cash_advance_requests WHERE id = ?').get(data.id);
        if (!r) return json(res, 404, {error: 'Request not found.'});
        const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(data.user_id);
        const actorRole = localProfile(actor)?.role;
        const requiredRole = ['finsecApprove', 'reject', 'approveLiquidation', 'rejectLiquidation'].includes(data.action)
          ? 'finsec'
          : ['release', 'record'].includes(data.action) ? 'treasurer' : 'requester';
        if (!actor || actorRole !== requiredRole) return json(res, 403, {error: 'This local account is not allowed to perform that action.'});
        if (data.action === 'submitLiquidation' && r.requester_id !== data.user_id) return json(res, 403, {error: 'Only the requester can submit this liquidation.'});
        const now = new Date().toISOString();
        const updates = {finsecApprove: {status: 'approved_for_disbursement', finsec_approved_at: now, approved_by_finsec: data.user_id}, reject: {status: 'rejected'}, release: {status: 'unliquidated_cash_advance', disbursed_at: now}, record: {status: 'for_voucher_recorded'}, approveLiquidation: {status: 'liquidated', liquidated_at: now}, rejectLiquidation: {status: 'rejected'}}[data.action];
        if (!updates) return json(res, 400, {error: 'Unsupported local workflow action.'});
        const set = Object.keys(updates).map(k => `${k} = ?`).join(', ');
        db.prepare(`UPDATE cash_advance_requests SET ${set}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(...Object.values(updates), data.id);
        localLog(data.user_id, 'Local workflow ' + data.action + ': ' + r.reference_no, 'cash_advance', data.id);
        return json(res, 200, {message: 'Local workflow action completed.'});
      }

      if (req.method === 'POST' && url.pathname === '/api/local/liquidations') {
        const data = await body(req);
        const requester = db.prepare('SELECT * FROM users WHERE id = ?').get(data.submitted_by);
        const request = db.prepare('SELECT * FROM cash_advance_requests WHERE id = ?').get(data.cash_advance_id);
        if (!requester || localProfile(requester).role !== 'requester' || !request || request.requester_id !== data.submitted_by) return json(res, 403, {error: 'Only the owning Requester can submit this liquidation.'});
        const liq = {id: data.id || id(), cash_advance_id: data.cash_advance_id, submitted_by: data.submitted_by, total_liquidated_amount: Number(data.total_liquidated_amount || 0), remarks: data.remarks || '', status: 'pending'};
        db.prepare('INSERT INTO liquidations (id,cash_advance_id,submitted_by,total_liquidated_amount,remarks,status) VALUES (?,?,?,?,?,?)').run(liq.id, liq.cash_advance_id, liq.submitted_by, liq.total_liquidated_amount, liq.remarks, liq.status);
        db.prepare("UPDATE cash_advance_requests SET status = 'for_liquidation_approval', updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(liq.cash_advance_id);
        localLog(liq.submitted_by, 'Local liquidation submitted', 'liquidation', liq.id);
        return json(res, 201, {liquidation: liq});
      }

      if (req.method === 'POST' && url.pathname === '/api/local/files') {
        const data = await body(req);
        if (!data.liquidation_id || !data.uploaded_by || !Array.isArray(data.files) || !data.files.length) return json(res, 400, {error: 'Local liquidation files are required.'});
        const saved = [];
        for (const file of data.files) {
          if (!file.file_name || !file.data) continue;
          const fileId = id();
          const safeName = String(file.file_name).replace(/[^a-zA-Z0-9._-]/g, '_');
          const storagePath = path.join(data.liquidation_id, `${fileId}-${safeName}`);
          const absolutePath = path.join(LOCAL_FILES_ROOT, storagePath);
          fs.mkdirSync(path.dirname(absolutePath), {recursive: true});
          const encoded = String(file.data).replace(/^data:[^;]+;base64,/, '');
          fs.writeFileSync(absolutePath, Buffer.from(encoded, 'base64'));
          db.prepare('INSERT INTO liquidation_files (id,liquidation_id,file_name,storage_path,file_type,uploaded_by) VALUES (?,?,?,?,?,?)').run(fileId, data.liquidation_id, file.file_name, storagePath, file.file_type || '', data.uploaded_by);
          saved.push({id: fileId, file_name: file.file_name, storage_path: storagePath});
        }
        localLog(data.uploaded_by, 'Local liquidation files uploaded', 'liquidation', data.liquidation_id, {count: saved.length});
        return json(res, 201, {files: saved});
      }

      return json(res, 404, {error: 'Local API route not found.'});
    } catch (error) { return json(res, 500, {error: error.message}); }
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/register') {
    try {
      const data = await body(req);
      const role = data.role || 'Requester';
      if (!data.name || !data.email || !data.password) return json(res, 400, {error: 'Name, email, and password are required.'});
      if (data.password.length < 6) return json(res, 400, {error: 'Password must be at least 6 characters.'});
      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(data.email.trim().toLowerCase());
      if (existing) return json(res, 409, {error: 'Registration failed: email is already registered.'});
      if (!['Requester', 'FinSec', 'Treasurer'].includes(role)) return json(res, 400, {error: 'Invalid role.'});
      if (role !== 'Requester' && db.prepare('SELECT id FROM users WHERE role = ?').get(role)) return json(res, 409, {error: `Registration failed: ${role} account already exists.`});
      const user = {id: id(), name: data.name.trim(), email: data.email.trim().toLowerCase(), password_hash: hash(data.password), role};
      db.prepare('INSERT INTO users (id,name,email,password_hash,role) VALUES (?,?,?,?,?)').run(user.id, user.name, user.email, user.password_hash, user.role);
      return json(res, 201, {message: 'Registration successful.', user: safeUser(user)});
    } catch (error) { return json(res, 500, {error: error.message}); }
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/login') {
    try {
      const data = await body(req); const user = db.prepare('SELECT * FROM users WHERE email = ?').get(String(data.email || '').trim().toLowerCase());
      if (!user || user.password_hash !== hash(String(data.password || ''))) return json(res, 401, {error: 'Login failed: invalid email or password.'});
      return json(res, 200, {message: 'Login successful.', user: safeUser(user)});
    } catch (error) { return json(res, 500, {error: error.message}); }
  }

  if (req.method === 'GET' && url.pathname === '/api/requests') {
    const rows = db.prepare('SELECT * FROM cash_advance_requests ORDER BY submitted_at DESC').all();
    return json(res, 200, rows);
  }

  if (req.method === 'POST' && url.pathname === '/api/requests') {
    try {
      const data = await body(req);
      if (!data.requester_id || !data.requester_name || !data.requester_email || !data.account_title || !data.amount) return json(res, 400, {error: 'Required request fields are missing.'});
      const request = {id: id(), reference_no: nextReference(), ...data, particulars: Array.isArray(data.particulars) ? JSON.stringify(data.particulars) : String(data.particulars), status: 'pending_finsec_approval'};
      db.prepare(`INSERT INTO cash_advance_requests (id,reference_no,requester_id,requester_name,requester_email,position,account_title,account_title_other,particulars,particulars_other,amount,needed_by,notes,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(request.id, request.reference_no, request.requester_id, request.requester_name, request.requester_email, request.position || '', request.account_title, request.account_title_other || '', request.particulars, request.particulars_other || '', Number(request.amount), request.needed_by || '', request.notes || '', request.status);
      return json(res, 201, {message: 'Cash advance submitted successfully.', reference_no: request.reference_no});
    } catch (error) { return json(res, 500, {error: error.message}); }
  }

  return json(res, 404, {error: 'API route not found.'});
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname.startsWith('/api/')) return api(req, res, url);
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, {error: 'Method not allowed.'});
  const validPortalModes = new Set(['requester', 'finsec', 'treasurer']);
  const requestedMode = url.searchParams.get('mode');
  if (url.pathname === '/' || url.pathname === '/index.html') {
    // Preserve an explicitly requested role mode instead of falling back to
    // the requester portal when a local role link is opened at the root URL.
    const mode = validPortalModes.has(requestedMode) ? requestedMode : 'requester';
    const target = new URL('/cash_advance_supabase.html', `http://${req.headers.host || 'localhost'}`);
    target.searchParams.set('mode', mode);
    const portal = url.searchParams.get('portal');
    if (portal === 'local-requester' || portal === 'cloud-requester') target.searchParams.set('portal', portal);
    res.writeHead(302, {Location: target.pathname + target.search});
    return res.end();
  }
  const requested = url.pathname === '/cash_advance_supabase.html'
    ? '/cash_advance_supabase.html'
    : url.pathname;
  if (!LOCAL_MODE && requested === '/cash_advance_supabase.html' &&
      !validPortalModes.has(requestedMode)) {
    res.writeHead(302, {Location: `/cash_advance_supabase.html?mode=${PORTAL_MODE}`});
    return res.end();
  }
  const file = path.resolve(PUBLIC_ROOT, `.${requested}`);
  if (!file.startsWith(PUBLIC_ROOT + path.sep) || !fs.existsSync(file)) return json(res, 404, {error: 'File not found.'});
  const types = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json'};
  res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream'});
  if (req.method === 'GET') fs.createReadStream(file).pipe(res); else res.end();
});

server.listen(PORT, () => console.log(`Liquidation Flow running at http://localhost:${PORT}`));
