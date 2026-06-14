const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

let db = null;

function getDbPath(userDataPath) {
  const dbDir = userDataPath || path.join(require('os').homedir(), '.aether-cloud');
  if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });
  return path.join(dbDir, 'aether-cloud.db');
}

function init(userDataPath) {
  const dbPath = getDbPath(userDataPath);
  db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS contacts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      notes TEXT,
      group_name TEXT,
      avatar_color TEXT,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS calendar_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      all_day INTEGER DEFAULT 0,
      category TEXT,
      color TEXT,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL,
      title TEXT,
      description TEXT,
      category TEXT,
      uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      size INTEGER
    );
    CREATE TABLE IF NOT EXISTS mail_config (
      key TEXT PRIMARY KEY,
      value TEXT
    );
    CREATE TABLE IF NOT EXISTS mail_cache (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      msg_uid INTEGER,
      sender TEXT,
      subject TEXT,
      body TEXT,
      date TEXT,
      is_read INTEGER DEFAULT 0
    );
  `);

  return db;
}

function getDb() {
  if (!db) throw new Error('Database not initialized');
  return db;
}

function close() {
  if (db) { db.close(); db = null; }
}

// Contacts
function getAllContacts() {
  return getDb().prepare('SELECT * FROM contacts ORDER BY name ASC').all();
}

function createContact(data) {
  const stmt = getDb().prepare(
    'INSERT INTO contacts (name, email, phone, notes, group_name, avatar_color) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const result = stmt.run(data.name, data.email || null, data.phone || null, data.notes || null, data.group_name || 'Allgemein', data.avatar_color || `hsl(${Math.floor(Math.random()*360)}, 65%, 45%)`);
  return result.lastInsertRowid;
}

function updateContact(id, data) {
  getDb().prepare(
    'UPDATE contacts SET name=?, email=?, phone=?, notes=?, group_name=?, avatar_color=?, updated_at=CURRENT_TIMESTAMP WHERE id=?'
  ).run(data.name, data.email, data.phone, data.notes, data.group_name, data.avatar_color, id);
}

function deleteContact(id) {
  getDb().prepare('DELETE FROM contacts WHERE id=?').run(id);
}

// Calendar
function getAllEvents() {
  return getDb().prepare('SELECT * FROM calendar_events ORDER BY start_date ASC').all();
}

function createEvent(data) {
  const stmt = getDb().prepare(
    'INSERT INTO calendar_events (title, description, start_date, end_date, all_day, category, color) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  const result = stmt.run(data.title, data.description || null, data.start_date, data.end_date, data.all_day || 0, data.category || 'Privat', data.color || '#3b82f6');
  return result.lastInsertRowid;
}

function updateEvent(id, data) {
  getDb().prepare(
    'UPDATE calendar_events SET title=?, description=?, start_date=?, end_date=?, all_day=?, category=?, color=?, updated_at=CURRENT_TIMESTAMP WHERE id=?'
  ).run(data.title, data.description, data.start_date, data.end_date, data.all_day, data.category, data.color, id);
}

function deleteEvent(id) {
  getDb().prepare('DELETE FROM calendar_events WHERE id=?').run(id);
}

// Photos
function getAllPhotos() {
  return getDb().prepare('SELECT * FROM photos ORDER BY uploaded_at DESC').all();
}

function createPhoto(data) {
  const stmt = getDb().prepare(
    'INSERT INTO photos (filename, title, description, category, size) VALUES (?, ?, ?, ?, ?)'
  );
  const result = stmt.run(data.filename, data.title || '', data.description || '', data.category || 'General', data.size || 0);
  return result.lastInsertRowid;
}

function deletePhoto(id) {
  const row = getDb().prepare('SELECT filename FROM photos WHERE id=?').get(id);
  getDb().prepare('DELETE FROM photos WHERE id=?').run(id);
  return row ? row.filename : null;
}

// Mail
function getMailConfig() {
  const rows = getDb().prepare('SELECT * FROM mail_config').all();
  const config = {};
  for (const r of rows) config[r.key] = r.value;
  return config;
}

function setMailConfig(data) {
  const stmt = getDb().prepare('INSERT OR REPLACE INTO mail_config (key, value) VALUES (?, ?)');
  const tx = getDb().transaction((entries) => {
    for (const [k, v] of Object.entries(entries)) stmt.run(k, String(v));
  });
  tx(data);
}

function getMailMessages() {
  return getDb().prepare('SELECT * FROM mail_cache ORDER BY id DESC').all();
}

function createMailMessage(data) {
  const stmt = getDb().prepare(
    'INSERT INTO mail_cache (sender, subject, body, date, is_read) VALUES (?, ?, ?, ?, ?)'
  );
  return stmt.run(data.sender, data.subject, data.body, data.date, data.is_read || 0).lastInsertRowid;
}

module.exports = {
  init, close, getDb,
  getAllContacts, createContact, updateContact, deleteContact,
  getAllEvents, createEvent, updateEvent, deleteEvent,
  getAllPhotos, createPhoto, deletePhoto,
  getMailConfig, setMailConfig, getMailMessages, createMailMessage
};
