<<<<<<< HEAD
let express;
try { express = require('express'); }
catch (e) {
  console.error('\nThe "express" package is not installed yet.\nRun this once inside the project folder, then start again:\n\n    npm install\n');
  process.exit(1);
}
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const UPLOAD_DIR = path.join(__dirname, 'uploads');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const CATS = ['Pothole', 'Garbage', 'Streetlight', 'Footpath', 'Water leak', 'Road hazard'];
const BOUNDS = { minLat: 12.80, maxLat: 13.18, minLng: 77.42, maxLng: 77.80 }; // Bengaluru only

/* ---------- storage: one JSON file, written atomically ---------- */
function seed() {
  const day = 864e5, now = Date.now();
  const mk = (id, t, c, sev, votes, reports, st, lat, lng, d, daysAgo, vols) => ({
    id, t, c, sev, lat, lng, d, img: null, st, reports,
    voters: Array.from({ length: votes }, (_, k) => 'seed' + id + '_' + k),
    vols: vols || [], note: '', confirmers: [], createdAt: now - daysAgo * day
  });
  return {
    nextId: 8,
    issues: [
      mk(1, 'Open manhole near Silk Board Junction', 'Road hazard', 5, 3, 2, 'Pending', 12.9177, 77.6238, 'Cover missing beside the service road. Hard to see after dark.', 1),
      mk(2, 'Large pothole on Outer Ring Road, Bellandur', 'Pothole', 2, 48, 4, 'Pending', 12.9304, 77.6784, 'Vehicles slow and swerve around it every morning.', 21),
      mk(3, 'Streetlights out on Cubbon Park walkway', 'Streetlight', 4, 31, 5, 'In Progress', 12.9763, 77.5929, 'Three lamps dark on the evening jogging path.', 12, ['Anita R.', 'Karthik S.']),
      mk(4, 'Overflowing bins near KR Market', 'Garbage', 3, 37, 3, 'Pending', 12.9650, 77.5775, 'Not collected for four days.', 5),
      mk(5, 'Water leak, Jayanagar 4th Block', 'Water leak', 4, 19, 2, 'Pending', 12.9250, 77.5938, 'Steady flow across the road from a joint in the main pipe.', 2),
      mk(6, 'Broken footpath on 100 Feet Road, Indiranagar', 'Footpath', 2, 11, 1, 'Pending', 12.9719, 77.6412, 'Uneven slabs. Hard for wheelchairs and prams.', 7),
      mk(7, 'Faded zebra crossing, Malleshwaram', 'Road hazard', 3, 22, 1, 'Resolved', 13.0035, 77.5646, 'Repainted and confirmed by neighbours.', 30, ['Malleshwaram Residents’ Group'])
    ]
  };
}
let db;
try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); }
catch (e) { db = seed(); save(); }
function save() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

/* ---------- helpers ---------- */
const clip = (s, n) => String(s == null ? '' : s).trim().slice(0, n);
function pub(i, voter) {
  return {
    id: i.id, t: i.t, c: i.c, sev: i.sev, lat: i.lat, lng: i.lng, d: i.d, img: i.img,
    st: i.st, reports: i.reports, votes: i.voters.length, voted: i.voters.includes(voter),
    vols: i.vols, note: i.note, conf: i.confirmers.length, createdAt: i.createdAt
  };
}
function find(req, res) {
  const i = db.issues.find(z => z.id === Number(req.params.id));
  if (!i) res.status(404).json({ error: 'Issue not found.' });
  return i;
}
function voterOf(req, res) {
  const v = clip(req.get('x-voter'), 64);
  if (!v) { res.status(400).json({ error: 'Missing voter id.' }); return null; }
  return v;
}

/* ---------- middleware ---------- */
app.use((req, res, next) => { // allow the front end to be served from another port or file://
  res.set({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, X-Voter',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
  });
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(express.json({ limit: '8mb' }));
app.use('/uploads', express.static(UPLOAD_DIR));
app.use(express.static(path.join(__dirname, 'public')));

/* ---------- API ---------- */
app.get('/api/issues', (req, res) => {
  const voter = clip(req.get('x-voter'), 64);
  res.json(db.issues.map(i => pub(i, voter)));
});

app.post('/api/issues', (req, res) => {
  const voter = voterOf(req, res); if (!voter) return;
  const b = req.body || {};
  const t = clip(b.t, 70), c = String(b.c), sev = Number(b.sev), lat = Number(b.lat), lng = Number(b.lng);
  if (!t) return res.status(400).json({ error: 'A short title is required.' });
  if (!CATS.includes(c)) return res.status(400).json({ error: 'Unknown category.' });
  if (!(sev >= 1 && sev <= 5)) return res.status(400).json({ error: 'Severity must be 1 to 5.' });
  if (!(lat >= BOUNDS.minLat && lat <= BOUNDS.maxLat && lng >= BOUNDS.minLng && lng <= BOUNDS.maxLng))
    return res.status(400).json({ error: 'CivicLens covers Bengaluru only.' });

  const id = db.nextId++;
  let img = null;
  if (b.photo) {
    const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.photo));
    if (!m) return res.status(400).json({ error: 'Photo must be a PNG, JPEG or WebP image.' });
    const name = id + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]);
    fs.writeFileSync(path.join(UPLOAD_DIR, name), Buffer.from(m[2], 'base64'));
    img = '/uploads/' + name;
  }
  const issue = { id, t, c, sev, lat, lng, d: clip(b.d, 500), img, st: 'Pending', reports: 1,
    voters: [voter], vols: [], note: '', confirmers: [], createdAt: Date.now() };
  db.issues.push(issue); save();
  res.status(201).json(pub(issue, voter));
});

app.post('/api/issues/:id/vote', (req, res) => {
  const voter = voterOf(req, res); if (!voter) return;
  const i = find(req, res); if (!i) return;
  const has = i.voters.includes(voter);
  if (req.body && req.body.on && !has) i.voters.push(voter);
  if (req.body && !req.body.on && has) i.voters = i.voters.filter(v => v !== voter);
  save(); res.json(pub(i, voter));
});

// "This is already reported": add support to an existing issue instead of creating a duplicate
app.post('/api/issues/:id/support', (req, res) => {
  const voter = voterOf(req, res); if (!voter) return;
  const i = find(req, res); if (!i) return;
  if (!i.voters.includes(voter)) i.voters.push(voter);
  i.reports += 1; save(); res.json(pub(i, voter));
});

app.post('/api/issues/:id/volunteer', (req, res) => {
  const voter = voterOf(req, res); if (!voter) return;
  const i = find(req, res); if (!i) return;
  const name = clip(req.body && req.body.name, 40);
  if (!name) return res.status(400).json({ error: 'Enter your name to volunteer.' });
  if (!['Pending', 'In Progress'].includes(i.st)) return res.status(409).json({ error: 'This issue is no longer taking volunteers.' });
  i.vols.push(name);
  if (i.st === 'Pending') i.st = 'In Progress';
  save(); res.json(pub(i, voter));
});

app.post('/api/issues/:id/fix', (req, res) => {
  const voter = voterOf(req, res); if (!voter) return;
  const i = find(req, res); if (!i) return;
  if (i.st !== 'In Progress' || !i.vols.length) return res.status(409).json({ error: 'A volunteer must pick this up first.' });
  i.st = 'Fix reported'; i.note = clip(req.body && req.body.note, 300); i.confirmers = [];
  save(); res.json(pub(i, voter));
});

app.post('/api/issues/:id/confirm', (req, res) => {
  const voter = voterOf(req, res); if (!voter) return;
  const i = find(req, res); if (!i) return;
  if (i.st !== 'Fix reported') return res.status(409).json({ error: 'There is no fix waiting to be checked.' });
  if (req.body && req.body.ok === false) { i.st = 'In Progress'; i.confirmers = []; }
  else {
    if (i.confirmers.includes(voter)) return res.status(409).json({ error: 'You have already confirmed this fix.' });
    i.confirmers.push(voter);
    if (i.confirmers.length >= 2) i.st = 'Resolved';
  }
  save(); res.json(pub(i, voter));
});

function start(port, left) {
  const srv = app.listen(port, () => {
    console.log('\nCivicLens is running. Open this address in your browser:\n\n    http://localhost:' + port + '\n');
    console.log('Keep this window open while you use the site. Press Ctrl+C to stop it.\n');
  });
  srv.on('error', err => {
    if (err.code === 'EADDRINUSE' && left > 0) {
      console.log('Port ' + port + ' is busy, trying ' + (port + 1) + '...');
      start(port + 1, left - 1);
    } else {
      console.error('Could not start the server: ' + err.message);
      process.exit(1);
    }
  });
}
start(Number(PORT), 10);
=======
let express;
try { express = require('express'); }
catch (e) {
  console.error('\nThe "express" package is not installed yet.\nRun this once inside the project folder, then start again:\n\n    npm install\n');
  process.exit(1);
}
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const UPLOAD_DIR = path.join(__dirname, 'uploads');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const CATS = ['Pothole', 'Garbage', 'Streetlight', 'Footpath', 'Water leak', 'Road hazard'];
const BOUNDS = { minLat: 12.80, maxLat: 13.18, minLng: 77.42, maxLng: 77.80 }; // Bengaluru only

/* ---------- storage: one JSON file, written atomically ---------- */
function seed() {
  const day = 864e5, now = Date.now();
  const mk = (id, t, c, sev, votes, reports, st, lat, lng, d, daysAgo, vols) => ({
    id, t, c, sev, lat, lng, d, img: null, st, reports,
    voters: Array.from({ length: votes }, (_, k) => 'seed' + id + '_' + k),
    vols: vols || [], note: '', confirmers: [], createdAt: now - daysAgo * day
  });
  return {
    nextId: 8,
    issues: [
      mk(1, 'Open manhole near Silk Board Junction', 'Road hazard', 5, 3, 2, 'Pending', 12.9177, 77.6238, 'Cover missing beside the service road. Hard to see after dark.', 1),
      mk(2, 'Large pothole on Outer Ring Road, Bellandur', 'Pothole', 2, 48, 4, 'Pending', 12.9304, 77.6784, 'Vehicles slow and swerve around it every morning.', 21),
      mk(3, 'Streetlights out on Cubbon Park walkway', 'Streetlight', 4, 31, 5, 'In Progress', 12.9763, 77.5929, 'Three lamps dark on the evening jogging path.', 12, ['Anita R.', 'Karthik S.']),
      mk(4, 'Overflowing bins near KR Market', 'Garbage', 3, 37, 3, 'Pending', 12.9650, 77.5775, 'Not collected for four days.', 5),
      mk(5, 'Water leak, Jayanagar 4th Block', 'Water leak', 4, 19, 2, 'Pending', 12.9250, 77.5938, 'Steady flow across the road from a joint in the main pipe.', 2),
      mk(6, 'Broken footpath on 100 Feet Road, Indiranagar', 'Footpath', 2, 11, 1, 'Pending', 12.9719, 77.6412, 'Uneven slabs. Hard for wheelchairs and prams.', 7),
      mk(7, 'Faded zebra crossing, Malleshwaram', 'Road hazard', 3, 22, 1, 'Resolved', 13.0035, 77.5646, 'Repainted and confirmed by neighbours.', 30, ['Malleshwaram Residents’ Group'])
    ]
  };
}
let db;
try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); }
catch (e) { db = seed(); save(); }
function save() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

/* ---------- helpers ---------- */
const clip = (s, n) => String(s == null ? '' : s).trim().slice(0, n);
function pub(i, voter) {
  return {
    id: i.id, t: i.t, c: i.c, sev: i.sev, lat: i.lat, lng: i.lng, d: i.d, img: i.img,
    st: i.st, reports: i.reports, votes: i.voters.length, voted: i.voters.includes(voter),
    vols: i.vols, note: i.note, conf: i.confirmers.length, createdAt: i.createdAt
  };
}
function find(req, res) {
  const i = db.issues.find(z => z.id === Number(req.params.id));
  if (!i) res.status(404).json({ error: 'Issue not found.' });
  return i;
}
function voterOf(req, res) {
  const v = clip(req.get('x-voter'), 64);
  if (!v) { res.status(400).json({ error: 'Missing voter id.' }); return null; }
  return v;
}

/* ---------- middleware ---------- */
app.use((req, res, next) => { // allow the front end to be served from another port or file://
  res.set({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, X-Voter',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
  });
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(express.json({ limit: '8mb' }));
app.use('/uploads', express.static(UPLOAD_DIR));
app.use(express.static(path.join(__dirname, 'public')));

/* ---------- API ---------- */
app.get('/api/issues', (req, res) => {
  const voter = clip(req.get('x-voter'), 64);
  res.json(db.issues.map(i => pub(i, voter)));
});

app.post('/api/issues', (req, res) => {
  const voter = voterOf(req, res); if (!voter) return;
  const b = req.body || {};
  const t = clip(b.t, 70), c = String(b.c), sev = Number(b.sev), lat = Number(b.lat), lng = Number(b.lng);
  if (!t) return res.status(400).json({ error: 'A short title is required.' });
  if (!CATS.includes(c)) return res.status(400).json({ error: 'Unknown category.' });
  if (!(sev >= 1 && sev <= 5)) return res.status(400).json({ error: 'Severity must be 1 to 5.' });
  if (!(lat >= BOUNDS.minLat && lat <= BOUNDS.maxLat && lng >= BOUNDS.minLng && lng <= BOUNDS.maxLng))
    return res.status(400).json({ error: 'CivicLens covers Bengaluru only.' });

  const id = db.nextId++;
  let img = null;
  if (b.photo) {
    const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.photo));
    if (!m) return res.status(400).json({ error: 'Photo must be a PNG, JPEG or WebP image.' });
    const name = id + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]);
    fs.writeFileSync(path.join(UPLOAD_DIR, name), Buffer.from(m[2], 'base64'));
    img = '/uploads/' + name;
  }
  const issue = { id, t, c, sev, lat, lng, d: clip(b.d, 500), img, st: 'Pending', reports: 1,
    voters: [voter], vols: [], note: '', confirmers: [], createdAt: Date.now() };
  db.issues.push(issue); save();
  res.status(201).json(pub(issue, voter));
});

app.post('/api/issues/:id/vote', (req, res) => {
  const voter = voterOf(req, res); if (!voter) return;
  const i = find(req, res); if (!i) return;
  const has = i.voters.includes(voter);
  if (req.body && req.body.on && !has) i.voters.push(voter);
  if (req.body && !req.body.on && has) i.voters = i.voters.filter(v => v !== voter);
  save(); res.json(pub(i, voter));
});

// "This is already reported": add support to an existing issue instead of creating a duplicate
app.post('/api/issues/:id/support', (req, res) => {
  const voter = voterOf(req, res); if (!voter) return;
  const i = find(req, res); if (!i) return;
  if (!i.voters.includes(voter)) i.voters.push(voter);
  i.reports += 1; save(); res.json(pub(i, voter));
});

app.post('/api/issues/:id/volunteer', (req, res) => {
  const voter = voterOf(req, res); if (!voter) return;
  const i = find(req, res); if (!i) return;
  const name = clip(req.body && req.body.name, 40);
  if (!name) return res.status(400).json({ error: 'Enter your name to volunteer.' });
  if (!['Pending', 'In Progress'].includes(i.st)) return res.status(409).json({ error: 'This issue is no longer taking volunteers.' });
  i.vols.push(name);
  if (i.st === 'Pending') i.st = 'In Progress';
  save(); res.json(pub(i, voter));
});

app.post('/api/issues/:id/fix', (req, res) => {
  const voter = voterOf(req, res); if (!voter) return;
  const i = find(req, res); if (!i) return;
  if (i.st !== 'In Progress' || !i.vols.length) return res.status(409).json({ error: 'A volunteer must pick this up first.' });
  i.st = 'Fix reported'; i.note = clip(req.body && req.body.note, 300); i.confirmers = [];
  save(); res.json(pub(i, voter));
});

app.post('/api/issues/:id/confirm', (req, res) => {
  const voter = voterOf(req, res); if (!voter) return;
  const i = find(req, res); if (!i) return;
  if (i.st !== 'Fix reported') return res.status(409).json({ error: 'There is no fix waiting to be checked.' });
  if (req.body && req.body.ok === false) { i.st = 'In Progress'; i.confirmers = []; }
  else {
    if (i.confirmers.includes(voter)) return res.status(409).json({ error: 'You have already confirmed this fix.' });
    i.confirmers.push(voter);
    if (i.confirmers.length >= 2) i.st = 'Resolved';
  }
  save(); res.json(pub(i, voter));
});

function start(port, left) {
  const srv = app.listen(port, () => {
    console.log('\nCivicLens is running. Open this address in your browser:\n\n    http://localhost:' + port + '\n');
    console.log('Keep this window open while you use the site. Press Ctrl+C to stop it.\n');
  });
  srv.on('error', err => {
    if (err.code === 'EADDRINUSE' && left > 0) {
      console.log('Port ' + port + ' is busy, trying ' + (port + 1) + '...');
      start(port + 1, left - 1);
    } else {
      console.error('Could not start the server: ' + err.message);
      process.exit(1);
    }
  });
}
start(Number(PORT), 10);
>>>>>>> 68ae21ce71d6f0900a41bcd0db5edfcb3c93e2a7
