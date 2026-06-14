const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

let db = null;
let dbPath = '';

function getDbPath(userDataPath) {
  const dbDir = userDataPath || path.join(require('os').homedir(), '.aether-cloud');
  if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });
  return path.join(dbDir, 'aether-cloud.db');
}

function init(userDataPath) {
  dbPath = getDbPath(userDataPath);
  db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS auth_tokens (
      token TEXT PRIMARY KEY,
      label TEXT DEFAULT 'master',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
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
      size INTEGER,
      deleted_at TEXT DEFAULT NULL
    );
    CREATE TABLE IF NOT EXISTS mail_config (
      key TEXT PRIMARY KEY,
      value TEXT
    );
    CREATE TABLE IF NOT EXISTS mail_cache (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      msg_uid TEXT,
      sender TEXT,
      subject TEXT,
      body TEXT,
      date TEXT,
      is_read INTEGER DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL DEFAULT '',
      content TEXT DEFAULT '',
      color TEXT DEFAULT '#1e293b',
      pinned INTEGER DEFAULT 0,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS files (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mimetype TEXT,
      size INTEGER DEFAULT 0,
      folder TEXT DEFAULT '/',
      uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  try { db.exec('ALTER TABLE photos ADD COLUMN deleted_at TEXT DEFAULT NULL'); } catch (_) {}

  return db;
}

function getDb() {
  if (!db) throw new Error('Database not initialized');
  return db;
}

function close() {
  if (db) { db.close(); db = null; }
}

function getDbPath_() { return dbPath; }

// Auth
function getOrCreateMasterToken() {
  let row = getDb().prepare("SELECT token FROM auth_tokens WHERE label='master'").get();
  if (row) return row.token;
  const token = crypto.randomBytes(32).toString('hex');
  getDb().prepare("INSERT INTO auth_tokens (token, label) VALUES (?, 'master')").run(token);
  return token;
}

function validateToken(token) {
  if (!token) return false;
  const row = getDb().prepare('SELECT token FROM auth_tokens WHERE token=?').get(token);
  return !!row;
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
  return getDb().prepare('SELECT * FROM photos WHERE deleted_at IS NULL ORDER BY uploaded_at DESC').all();
}

function createPhoto(data) {
  const stmt = getDb().prepare(
    'INSERT INTO photos (filename, title, description, category, size) VALUES (?, ?, ?, ?, ?)'
  );
  const result = stmt.run(data.filename, data.title || '', data.description || '', data.category || 'General', data.size || 0);
  return result.lastInsertRowid;
}

function trashPhoto(id) {
  const row = getDb().prepare('SELECT filename FROM photos WHERE id=?').get(id);
  getDb().prepare('UPDATE photos SET deleted_at=CURRENT_TIMESTAMP WHERE id=?').run(id);
  return row ? row.filename : null;
}

function restorePhoto(id) {
  getDb().prepare('UPDATE photos SET deleted_at=NULL WHERE id=?').run(id);
}

function getTrash() {
  return getDb().prepare('SELECT * FROM photos WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC').all();
}

function permanentDeletePhoto(id) {
  const row = getDb().prepare('SELECT filename FROM photos WHERE id=?').get(id);
  getDb().prepare('DELETE FROM photos WHERE id=?').run(id);
  return row ? row.filename : null;
}

function emptyTrash() {
  const rows = getDb().prepare('SELECT filename FROM photos WHERE deleted_at IS NOT NULL').all();
  getDb().prepare('DELETE FROM photos WHERE deleted_at IS NOT NULL').run();
  return rows.map(r => r.filename);
}

// Notes
function getAllNotes() {
  return getDb().prepare('SELECT * FROM notes ORDER BY pinned DESC, updated_at DESC').all();
}

function createNote(data) {
  const stmt = getDb().prepare('INSERT INTO notes (title, content, color, pinned) VALUES (?, ?, ?, ?)');
  return stmt.run(data.title || '', data.content || '', data.color || '#1e293b', data.pinned || 0).lastInsertRowid;
}

function updateNote(id, data) {
  getDb().prepare('UPDATE notes SET title=?, content=?, color=?, pinned=?, updated_at=CURRENT_TIMESTAMP WHERE id=?')
    .run(data.title, data.content, data.color, data.pinned || 0, id);
}

function deleteNote(id) {
  getDb().prepare('DELETE FROM notes WHERE id=?').run(id);
}

// Files
function getAllFiles() {
  return getDb().prepare('SELECT * FROM files ORDER BY uploaded_at DESC').all();
}

function createFile(data) {
  const stmt = getDb().prepare('INSERT INTO files (filename, original_name, mimetype, size, folder) VALUES (?, ?, ?, ?, ?)');
  return stmt.run(data.filename, data.original_name, data.mimetype || 'application/octet-stream', data.size || 0, data.folder || '/').lastInsertRowid;
}

function getFile(id) {
  return getDb().prepare('SELECT * FROM files WHERE id=?').get(id);
}

function deleteFile(id) {
  const row = getDb().prepare('SELECT filename FROM files WHERE id=?').get(id);
  getDb().prepare('DELETE FROM files WHERE id=?').run(id);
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
    'INSERT INTO mail_cache (msg_uid, sender, subject, body, date, is_read) VALUES (?, ?, ?, ?, ?, ?)'
  );
  return stmt.run(data.msg_uid || null, data.sender, data.subject, data.body, data.date, data.is_read || 0).lastInsertRowid;
}

function clearMailCache() {
  getDb().prepare('DELETE FROM mail_cache').run();
}

// Backup
function createBackup(backupDir) {
  if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const dest = path.join(backupDir, `aether-cloud_${ts}.db`);
  getDb().exec(`VACUUM INTO '${dest.replace(/'/g, "''")}'`);

  const backups = fs.readdirSync(backupDir)
    .filter(f => f.startsWith('aether-cloud_') && f.endsWith('.db'))
    .sort();
  while (backups.length > 5) {
    fs.unlinkSync(path.join(backupDir, backups.shift()));
  }
  return dest;
}

module.exports = {
  init, close, getDb, getDbPath_,
  getOrCreateMasterToken, validateToken,
  getAllContacts, createContact, updateContact, deleteContact,
  getAllEvents, createEvent, updateEvent, deleteEvent,
  getAllPhotos, createPhoto, trashPhoto, restorePhoto, getTrash, permanentDeletePhoto, emptyTrash,
  getAllNotes, createNote, updateNote, deleteNote,
  getAllFiles, createFile, getFile, deleteFile,
  getMailConfig, setMailConfig, getMailMessages, createMailMessage, clearMailCache,
  createBackup
};
