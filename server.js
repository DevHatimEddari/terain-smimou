const express = require('express');
const session = require('express-session');
const flash = require('connect-flash');
const ejsLayouts = require('express-ejs-layouts');
const bcrypt = require('bcryptjs');
const path = require('path');
const Database = require('better-sqlite3');
const { TRANSLATIONS } = require('./translations');

const app = express();
const db = new Database(path.join(__dirname, 'terrain.db'));

// ─── Init DB ────────────────────────────────────────────────────────────────

function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admin (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS reservation (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nom TEXT NOT NULL,
      telephone TEXT NOT NULL,
      date_reservation TEXT NOT NULL,
      heure_debut TEXT NOT NULL,
      heure_fin TEXT NOT NULL,
      sport TEXT NOT NULL,
      statut TEXT DEFAULT 'en attente',
      notes TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS time_slot (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      is_active INTEGER DEFAULT 1,
      sort_order INTEGER DEFAULT 0
    );
  `);

  const admin = db.prepare('SELECT * FROM admin LIMIT 1').get();
  if (!admin) {
    const hash = bcrypt.hashSync('berserker2005@', 10);
    db.prepare('INSERT INTO admin (username, password_hash) VALUES (?, ?)').run('admin', hash);
  }

  const resCount = db.prepare('SELECT COUNT(*) as cnt FROM reservation').get();
  if (resCount.cnt === 0) {
    const stmt = db.prepare(
      'INSERT INTO reservation (nom, telephone, date_reservation, heure_debut, heure_fin, sport, statut) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    const samples = [
      ['Mohammed Ait Brahim', '0661234567', '2026-04-01', '08:00', '10:00', 'Football', 'confirmé'],
      ['Hassan Eddari',       '0672345678', '2026-04-01', '10:00', '12:00', 'Basketball', 'confirmé'],
      ['Fatima Benali',       '0683456789', '2026-04-02', '14:00', '16:00', 'Volleyball', 'en attente'],
      ['Youssef Ouzine',      '0694567890', '2026-04-03', '16:00', '18:00', 'Football', 'en attente'],
      ['Aicha Moustaqim',     '0615678901', '2026-04-04', '08:00', '10:00', 'Tennis', 'annulé'],
      ['Rachid Bouhali',      '0626789012', '2026-04-05', '10:00', '12:00', 'Football', 'confirmé'],
    ];
    for (const s of samples) stmt.run(...s);
  }

  const slotCount = db.prepare('SELECT COUNT(*) as cnt FROM time_slot').get();
  if (slotCount.cnt === 0) {
    const stmt = db.prepare(
      'INSERT INTO time_slot (start_time, end_time, is_active, sort_order) VALUES (?, ?, 1, ?)'
    );
    [['08:00','10:00',0],['10:00','12:00',1],['12:00','14:00',2],
     ['14:00','16:00',3],['16:00','18:00',4],['18:00','20:00',5]]
      .forEach(([s,e,o]) => stmt.run(s, e, o));
  }
}

// ─── Template Engine ─────────────────────────────────────────────────────────

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(ejsLayouts);
app.set('layout', 'layout');

// ─── Middleware ───────────────────────────────────────────────────────────────

app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({
  secret: process.env.SECRET_KEY || 'terrain-smimou-secret-2024',
  resave: false,
  saveUninitialized: false,
  cookie: { secure: false },
}));
app.use(flash());

app.use((req, res, next) => {
  const lang = (req.session.lang && TRANSLATIONS[req.session.lang]) ? req.session.lang : 'fr';
  const t = TRANSLATIONS[lang];
  res.locals.t = t;
  res.locals.lang = lang;
  res.locals.LANGS = Object.entries(TRANSLATIONS).map(([code, v]) => ({ code, name: v.lang_name }));
  res.locals.now = new Date();
  res.locals.session = req.session;
  res.locals.messages = req.flash();
  res.locals.extraHead = '';
  res.locals.extraScripts = '';
  next();
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getActiveSlots() {
  return db.prepare('SELECT * FROM time_slot WHERE is_active = 1 ORDER BY sort_order').all()
    .map(s => [s.start_time, s.end_time]);
}

function loginRequired(req, res, next) {
  if (!req.session.adminLoggedIn) {
    req.flash('warning', 'Veuillez vous connecter.');
    return res.redirect('/admin/login');
  }
  next();
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${y}`;
}

function formatDateTime(dtStr) {
  if (!dtStr) return '';
  const [date, time] = dtStr.split(' ');
  const [y, m, d] = date.split('-');
  return `${d}/${m}/${y} ${time ? time.slice(0,5) : ''}`;
}

function statutBadge(statut) {
  return { 'confirmé': 'success', 'en attente': 'warning', 'annulé': 'danger' }[statut] || 'secondary';
}

function weekday(year, month, day) {
  return (new Date(year, month - 1, day).getDay() + 6) % 7;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function getDaysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

// ─── Routes ───────────────────────────────────────────────────────────────────

app.get('/set_language/:lang', (req, res) => {
  const { lang } = req.params;
  if (TRANSLATIONS[lang]) req.session.lang = lang;
  res.redirect(req.headers.referer || '/');
});

app.get('/', (req, res) => {
  const today = new Date().toISOString().split('T')[0];
  const upcoming = db.prepare(`
    SELECT * FROM reservation
    WHERE date_reservation >= ? AND statut = 'confirmé'
    ORDER BY date_reservation, heure_debut LIMIT 5
  `).all(today);
  res.render('index', { upcoming, formatDate });
});

app.get('/reservation', (req, res) => {
  const today = new Date().toISOString().split('T')[0];
  res.render('reservation', { today, slots: getActiveSlots() });
});

app.post('/reservation', (req, res) => {
  const { nom, telephone, date_reservation, heure_debut, heure_fin, sport, notes } = req.body;
  if (!nom || !telephone || !date_reservation || !heure_debut || !heure_fin || !sport) {
    req.flash('danger', 'Veuillez remplir tous les champs obligatoires.');
    return res.redirect('/reservation');
  }
  const conflict = db.prepare(
    "SELECT * FROM reservation WHERE date_reservation = ? AND heure_debut = ? AND statut = 'confirmé'"
  ).get(date_reservation, heure_debut);
  if (conflict) {
    req.flash('danger', 'Ce créneau est déjà réservé. Veuillez choisir un autre horaire.');
    return res.redirect('/reservation');
  }
  db.prepare(
    'INSERT INTO reservation (nom, telephone, date_reservation, heure_debut, heure_fin, sport, notes) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(nom.trim(), telephone.trim(), date_reservation, heure_debut, heure_fin, sport, (notes || '').trim());
  req.flash('success', 'Votre réservation a été soumise avec succès ! Nous vous contacterons pour confirmation.');
  const [y, m] = date_reservation.split('-');
  res.redirect(`/planning?month=${parseInt(m)}&year=${parseInt(y)}`);
});

app.get('/planning', (req, res) => {
  const todayDate = new Date();
  let month = parseInt(req.query.month) || (todayDate.getMonth() + 1);
  let year  = parseInt(req.query.year)  || todayDate.getFullYear();
  if (month < 1)  { month = 12; year -= 1; }
  if (month > 12) { month = 1;  year += 1; }

  const numDays = getDaysInMonth(year, month);
  const slots   = getActiveSlots();

  const monthStr = `${year}-${pad2(month)}`;
  const reservations = db.prepare(
    "SELECT * FROM reservation WHERE date_reservation LIKE ?"
  ).all(`${monthStr}-%`);

  const lookup = {};
  for (const r of reservations) {
    const day = parseInt(r.date_reservation.split('-')[2]);
    if (!lookup[day]) lookup[day] = {};
    lookup[day][r.heure_debut] = r;
  }

  const prevMonth = month > 1 ? month - 1 : 12;
  const prevYear  = month > 1 ? year : year - 1;
  const nextMonth = month < 12 ? month + 1 : 1;
  const nextYear  = month < 12 ? year : year + 1;

  res.locals.extraHead = `<style>
    .planning-table { font-size: .82rem; }
    .planning-table th { white-space: nowrap; text-align: center; vertical-align: middle; }
    .planning-table td { vertical-align: middle; padding: 4px 6px; min-width: 120px; }
    .day-col { width: 60px; font-weight: 700; text-align: center; white-space: nowrap; }
    .slot-free { background: #f1f8e9; color: #4caf50; text-align: center; font-size: .78rem; border-radius: 6px; padding: 6px 4px; cursor: pointer; transition: background .15s; }
    .slot-free:hover { background: #c8e6c9; }
    .slot-free .reserve-btn { color: #388e3c; font-size: .75rem; font-weight: 600; background: none; border: none; padding: 0; cursor: pointer; }
    .slot-booked { background: #e8f5e9; border-left: 3px solid #2e7d32; border-radius: 6px; padding: 5px 7px; font-size: .78rem; }
    .slot-booked.waiting { background: #fff8e1; border-left-color: #f9a825; }
    .slot-booked.cancelled { background: #fce4ec; border-left-color: #c62828; opacity: .7; }
    [dir="rtl"] .slot-booked { border-left: none; border-right: 3px solid #2e7d32; }
    [dir="rtl"] .slot-booked.waiting { border-right-color: #f9a825; }
    [dir="rtl"] .slot-booked.cancelled { border-right-color: #c62828; }
    .slot-name { font-weight: 600; display: block; }
    .slot-sport { color: #555; font-size: .72rem; }
    .today-row { background: #e8f5e9 !important; }
    .day-num { font-size: .95rem; }
    .day-label { font-size: .68rem; color: #888; }
    .weekend-row td.day-col { color: #c62828; }
    .modal-header { background: #2e7d32; color: #fff; }
    .modal-header .btn-close { filter: invert(1); }
  </style>`;

  res.locals.extraScripts = `<script>
function openReserveModal(dateStr, heureDebut, heureFin, label) {
  document.getElementById('modal_date').value        = dateStr;
  document.getElementById('modal_heure_debut').value = heureDebut;
  document.getElementById('modal_heure_fin').value   = heureFin;
  document.getElementById('slotInfoText').textContent = label + '  ·  ' + heureDebut + ' – ' + heureFin;
  document.querySelector('#reserveModal form')
    .querySelectorAll('input[type=text],input[type=tel],select,textarea')
    .forEach(el => el.value = '');
  new bootstrap.Modal(document.getElementById('reserveModal')).show();
}
</script>`;

  res.render('planning', {
    year, month, numDays, slots, lookup, today: todayDate,
    prevMonth, prevYear, nextMonth, nextYear,
    weekday, pad2,
  });
});

// ─── Admin routes ─────────────────────────────────────────────────────────────

app.get('/admin/login', (req, res) => {
  if (req.session.adminLoggedIn) return res.redirect('/admin');
  res.render('admin_login');
});

app.post('/admin/login', (req, res) => {
  const { username, password } = req.body;
  const admin = db.prepare('SELECT * FROM admin WHERE username = ?').get(username);
  if (admin && bcrypt.compareSync(password, admin.password_hash)) {
    req.session.adminLoggedIn = true;
    req.session.adminUsername = admin.username;
    req.flash('success', 'Connexion réussie !');
    return res.redirect('/admin');
  }
  req.flash('danger', "Nom d'utilisateur ou mot de passe incorrect.");
  res.redirect('/admin/login');
});

app.get('/admin/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/admin/login');
  });
});

app.get(['/admin', '/admin/dashboard'], loginRequired, (req, res) => {
  const { statut, date, sport } = req.query;
  let query = 'SELECT * FROM reservation WHERE 1=1';
  const params = [];
  if (statut) { query += ' AND statut = ?'; params.push(statut); }
  if (date)   { query += ' AND date_reservation = ?'; params.push(date); }
  if (sport)  { query += ' AND sport = ?'; params.push(sport); }
  query += ' ORDER BY date_reservation DESC, heure_debut';

  const reservations = db.prepare(query).all(...params);
  const stats = {
    total:      db.prepare('SELECT COUNT(*) as c FROM reservation').get().c,
    confirmées: db.prepare("SELECT COUNT(*) as c FROM reservation WHERE statut = 'confirmé'").get().c,
    en_attente: db.prepare("SELECT COUNT(*) as c FROM reservation WHERE statut = 'en attente'").get().c,
    annulées:   db.prepare("SELECT COUNT(*) as c FROM reservation WHERE statut = 'annulé'").get().c,
  };
  const sports = db.prepare('SELECT DISTINCT sport FROM reservation').all().map(r => r.sport);

  res.render('admin_dashboard', {
    reservations, stats, sports,
    statut_filter: statut || '',
    date_filter: date || '',
    sport_filter: sport || '',
    formatDate, formatDateTime, statutBadge,
  });
});

app.post('/admin/reservation/:rid/statut', loginRequired, (req, res) => {
  const { rid } = req.params;
  const { statut } = req.body;
  if (['confirmé', 'en attente', 'annulé'].includes(statut)) {
    db.prepare('UPDATE reservation SET statut = ? WHERE id = ?').run(statut, rid);
    req.flash('success', `Réservation #${rid} mise à jour.`);
  }
  res.redirect('/admin');
});

app.post('/admin/reservation/:rid/delete', loginRequired, (req, res) => {
  const { rid } = req.params;
  db.prepare('DELETE FROM reservation WHERE id = ?').run(rid);
  req.flash('info', `Réservation #${rid} supprimée.`);
  res.redirect('/admin');
});

app.get('/admin/reservation/new', loginRequired, (req, res) => {
  res.render('admin_new_reservation', { slots: getActiveSlots() });
});

app.post('/admin/reservation/new', loginRequired, (req, res) => {
  const { nom, telephone, date_reservation, heure_debut, heure_fin, sport, statut, notes } = req.body;
  if (!nom || !telephone || !date_reservation || !heure_debut || !heure_fin || !sport) {
    req.flash('danger', 'Veuillez remplir tous les champs obligatoires.');
    return res.redirect('/admin/reservation/new');
  }
  db.prepare(
    'INSERT INTO reservation (nom, telephone, date_reservation, heure_debut, heure_fin, sport, statut, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(nom.trim(), telephone.trim(), date_reservation, heure_debut, heure_fin, sport, statut || 'en attente', (notes || '').trim());
  req.flash('success', 'Réservation ajoutée avec succès.');
  res.redirect('/admin');
});

app.get('/admin/settings', loginRequired, (req, res) => {
  const all_slots = db.prepare('SELECT * FROM time_slot ORDER BY sort_order').all();
  res.render('admin_settings', { all_slots });
});

app.post('/admin/settings', loginRequired, (req, res) => {
  const { action, slot_id, start_time, end_time } = req.body;
  if (action === 'add' && start_time && end_time) {
    const maxOrder = db.prepare('SELECT MAX(sort_order) as m FROM time_slot').get().m || 0;
    db.prepare('INSERT INTO time_slot (start_time, end_time, is_active, sort_order) VALUES (?, ?, 1, ?)').run(start_time, end_time, maxOrder + 1);
    req.flash('success', 'Créneau ajouté.');
  } else if (action === 'delete' && slot_id) {
    db.prepare('DELETE FROM time_slot WHERE id = ?').run(slot_id);
    req.flash('info', 'Créneau supprimé.');
  } else if (action === 'toggle' && slot_id) {
    const slot = db.prepare('SELECT * FROM time_slot WHERE id = ?').get(slot_id);
    if (slot) db.prepare('UPDATE time_slot SET is_active = ? WHERE id = ?').run(slot.is_active ? 0 : 1, slot_id);
  }
  res.redirect('/admin/settings');
});

// ─── Start ────────────────────────────────────────────────────────────────────

initDb();
app.listen(5000, '0.0.0.0', () => {
  console.log('Server running on http://0.0.0.0:5000');
});
