const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

const db = require('./database');

let photosDir = '';
let filesDir = '';
let rendererDir = '';
let sharp = null;
try { sharp = require('sharp'); } catch (_) {}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.gif': 'image/gif', '.pdf': 'application/pdf',
  '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.zip': 'application/zip',
};

let tunnelDomain = '';

function corsHeaders(req) {
  const origin = req.headers.origin || '';
  const allowed = ['http://localhost', 'http://127.0.0.1'];
  if (tunnelDomain) allowed.push(`https://${tunnelDomain}`);
  const match = allowed.find(a => origin.startsWith(a));
  return {
    'Access-Control-Allow-Origin': match || allowed[0],
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Credentials': 'true',
  };
}

function sendJson(res, req, data, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(req) });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

function serveStatic(res, req, filePath) {
  if (!fs.existsSync(filePath)) { res.writeHead(404); res.end(); return; }
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME[ext] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': mime,
    ...corsHeaders(req),
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
  });
  fs.createReadStream(filePath).pipe(res);
}

function parseMultipart(body, boundary) {
  const results = [];
  const parts = body.toString('binary').split('--' + boundary);
  for (const part of parts) {
    if (part.includes('filename=')) {
      const headerEnd = part.indexOf('\r\n\r\n');
      if (headerEnd === -1) continue;
      const headers = part.slice(0, headerEnd);
      const fnMatch = headers.match(/filename="([^"]+)"/);
      const ctMatch = headers.match(/Content-Type:\s*(.+)/i);
      const filename = fnMatch ? fnMatch[1] : 'upload';
      const contentType = ctMatch ? ctMatch[1].trim() : 'application/octet-stream';
      let fileData = part.slice(headerEnd + 4);
      if (fileData.endsWith('\r\n')) fileData = fileData.slice(0, -2);
      results.push({ filename, contentType, data: Buffer.from(fileData, 'binary') });
    }
  }
  return results;
}

function isLocalhost(req) {
  const ip = req.socket.remoteAddress || '';
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

function authenticate(req, parsed) {
  if (isLocalhost(req)) return true;
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return db.validateToken(authHeader.slice(7));
  }
  if (parsed.query && parsed.query.token) {
    return db.validateToken(parsed.query.token);
  }
  return false;
}

async function generateThumbnail(inputPath, outputPath) {
  if (!sharp) return false;
  try {
    await sharp(inputPath).resize(320, 320, { fit: 'cover' }).webp({ quality: 75 }).toFile(outputPath);
    return true;
  } catch (_) { return false; }
}

function createServer(port, userDataPath, tunnelModule) {
  photosDir = path.join(userDataPath, 'photos');
  filesDir = path.join(userDataPath, 'files');
  if (!fs.existsSync(photosDir)) fs.mkdirSync(photosDir, { recursive: true });
  if (!fs.existsSync(filesDir)) fs.mkdirSync(filesDir, { recursive: true });

  const isDev = !process.resourcesPath || process.resourcesPath.includes('node_modules');
  rendererDir = isDev
    ? path.join(__dirname, '..', 'renderer')
    : path.join(__dirname, '..', 'renderer');

  const server = http.createServer(async (req, res) => {
    const parsed = url.parse(req.url, true);
    const pathname = parsed.pathname;

    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders(req));
      res.end();
      return;
    }

    // Public: auth endpoints
    if (pathname === '/api/auth/check' && req.method === 'GET') {
      const valid = authenticate(req, parsed);
      sendJson(res, req, { authenticated: valid });
      return;
    }

    // All other API routes require auth (except static for login page)
    if (pathname.startsWith('/api/')) {
      if (!authenticate(req, parsed)) {
        sendJson(res, req, { error: 'Nicht autorisiert' }, 401);
        return;
      }
    }

    // Static: photos & thumbnails
    if (pathname.startsWith('/photos/thumb/')) {
      const filename = path.basename(pathname);
      const thumbPath = path.join(photosDir, 'thumb_' + filename.replace(path.extname(filename), '.webp'));
      if (fs.existsSync(thumbPath)) {
        serveStatic(res, req, thumbPath);
      } else {
        serveStatic(res, req, path.join(photosDir, filename));
      }
      return;
    }
    if (pathname.startsWith('/photos/')) {
      if (!authenticate(req, parsed)) { res.writeHead(401); res.end(); return; }
      const filename = path.basename(pathname);
      serveStatic(res, req, path.join(photosDir, filename));
      return;
    }

    // Static: PWA, manifests, icons, sw.js
    if (pathname.startsWith('/pwa/') || pathname.startsWith('/manifests/') || pathname.startsWith('/icons/') || pathname === '/sw.js') {
      const relPath = pathname === '/sw.js' ? 'pwa/sw.js' : pathname.slice(1);
      serveStatic(res, req, path.join(rendererDir, relPath));
      return;
    }

    // Static: setup
    if (pathname.startsWith('/setup/')) {
      serveStatic(res, req, path.join(rendererDir, pathname.slice(1)));
      return;
    }

    // Root
    if (pathname === '/' || pathname === '/index.html') {
      serveStatic(res, req, path.join(rendererDir, 'index.html'));
      return;
    }

    // API routes
    if (pathname.startsWith('/api/')) {
      try {
        await handleApi(req, res, pathname, parsed, tunnelModule, port, userDataPath);
      } catch (err) {
        sendJson(res, req, { error: err.message }, 500);
      }
      return;
    }

    res.writeHead(404);
    res.end();
  });

  server.listen(port, '0.0.0.0', () => {
    console.log(`Aether Cloud Server: http://localhost:${port}`);
  });

  return server;
}

async function handleApi(req, res, pathname, parsed, tunnel, port, userDataPath) {
  const method = req.method;

  // Update tunnel domain for CORS
  const st = tunnel.getStatus();
  if (st.domain) tunnelDomain = st.domain;

  // Auth: get token (localhost only)
  if (pathname === '/api/auth/qr' && method === 'GET') {
    if (!isLocalhost(req)) { sendJson(res, req, { error: 'Nur lokal erlaubt' }, 403); return; }
    const token = db.getOrCreateMasterToken();
    const tunnelUrl = st.running && st.url ? st.url : `http://localhost:${port}`;
    sendJson(res, req, { token, url: `${tunnelUrl}/?token=${token}` });
    return;
  }

  // Status
  if (pathname === '/api/status' && method === 'GET') {
    sendJson(res, req, st);
    return;
  }

  // Setup: Login
  if (pathname === '/api/setup/login' && method === 'POST') {
    const loginUrl = await tunnel.startLogin();
    sendJson(res, req, { success: true, url: loginUrl });
    return;
  }

  // Setup: Quick Tunnel
  if (pathname === '/api/setup/quick' && method === 'POST') {
    const tunnelUrl = await tunnel.startQuickTunnel(port);
    sendJson(res, req, { success: !!tunnelUrl, url: tunnelUrl });
    return;
  }

  // Setup: Named Tunnel
  if (pathname === '/api/setup/create' && method === 'POST') {
    const body = JSON.parse((await readBody(req)).toString());
    const domain = body.domain;
    if (!domain) { sendJson(res, req, { error: 'Domain fehlt' }, 400); return; }
    const tunnelUrl = await tunnel.startNamedTunnel(port, domain, userDataPath);
    sendJson(res, req, { success: !!tunnelUrl, url: tunnelUrl });
    return;
  }

  // Setup: Stop
  if (pathname === '/api/setup/stop' && method === 'POST') {
    tunnel.stopTunnel();
    sendJson(res, req, { success: true });
    return;
  }

  // Contacts
  if (pathname === '/api/contacts') {
    if (method === 'GET') { sendJson(res, req, db.getAllContacts()); }
    else if (method === 'POST') {
      const data = JSON.parse((await readBody(req)).toString());
      const id = db.createContact(data);
      sendJson(res, req, { id, success: true });
    }
    return;
  }
  if (pathname.startsWith('/api/contacts/')) {
    const id = parseInt(pathname.split('/').pop());
    if (method === 'PUT') {
      const data = JSON.parse((await readBody(req)).toString());
      db.updateContact(id, data);
      sendJson(res, req, { success: true });
    } else if (method === 'DELETE') {
      db.deleteContact(id);
      sendJson(res, req, { success: true });
    }
    return;
  }

  // Notes
  if (pathname === '/api/notes') {
    if (method === 'GET') { sendJson(res, req, db.getAllNotes()); }
    else if (method === 'POST') {
      const data = JSON.parse((await readBody(req)).toString());
      const id = db.createNote(data);
      sendJson(res, req, { id, success: true });
    }
    return;
  }
  if (pathname.startsWith('/api/notes/')) {
    const id = parseInt(pathname.split('/').pop());
    if (method === 'PUT') {
      const data = JSON.parse((await readBody(req)).toString());
      db.updateNote(id, data);
      sendJson(res, req, { success: true });
    } else if (method === 'DELETE') {
      db.deleteNote(id);
      sendJson(res, req, { success: true });
    }
    return;
  }

  // Files
  if (pathname === '/api/files' && method === 'GET') {
    sendJson(res, req, db.getAllFiles());
    return;
  }
  if (pathname === '/api/files/upload' && method === 'POST') {
    const body = await readBody(req);
    const ct = req.headers['content-type'] || '';
    if (ct.includes('multipart/form-data')) {
      const boundary = ct.split('boundary=')[1];
      const parts = parseMultipart(body, boundary);
      if (parts.length > 0) {
        const file = parts[0];
        const safeName = file.filename.replace(/[^a-zA-Z0-9._-]/g, '');
        const uniqueName = `${Date.now()}_${safeName}`;
        fs.writeFileSync(path.join(filesDir, uniqueName), file.data);
        const id = db.createFile({
          filename: uniqueName,
          original_name: file.filename,
          mimetype: file.contentType,
          size: file.data.length
        });
        sendJson(res, req, { id, filename: uniqueName, success: true });
        return;
      }
    }
    sendJson(res, req, { error: 'Ungültiger Upload' }, 400);
    return;
  }
  if (pathname.startsWith('/api/files/download/')) {
    const id = parseInt(pathname.split('/').pop());
    const file = db.getFile(id);
    if (file) {
      const fp = path.join(filesDir, file.filename);
      if (fs.existsSync(fp)) {
        const stat = fs.statSync(fp);
        res.writeHead(200, {
          'Content-Type': file.mimetype || 'application/octet-stream',
          'Content-Length': stat.size,
          'Content-Disposition': `attachment; filename="${encodeURIComponent(file.original_name)}"`,
          ...corsHeaders(req)
        });
        fs.createReadStream(fp).pipe(res);
        return;
      }
    }
    sendJson(res, req, { error: 'Datei nicht gefunden' }, 404);
    return;
  }
  if (pathname.startsWith('/api/files/') && method === 'DELETE') {
    const id = parseInt(pathname.split('/').pop());
    const filename = db.deleteFile(id);
    if (filename) {
      const fp = path.join(filesDir, filename);
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
    }
    sendJson(res, req, { success: true });
    return;
  }

  // Serve APK download
  if (pathname === '/api/apk' && method === 'GET') {
    const apkPaths = [
      path.join(userDataPath, '..', 'extraResources', 'AetherFotos.apk'),
      path.join(__dirname, '..', '..', 'extraResources', 'AetherFotos.apk'),
      path.join(__dirname, '..', '..', 'mobile-app', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk')
    ];
    let apkPath = null;
    for (const p of apkPaths) { if (fs.existsSync(p)) { apkPath = p; break; } }
    if (apkPath) {
      const stat = fs.statSync(apkPath);
      res.writeHead(200, {
        'Content-Type': 'application/vnd.android.package-archive',
        'Content-Length': stat.size,
        'Content-Disposition': 'attachment; filename="AetherFotos.apk"',
        ...corsHeaders(req)
      });
      fs.createReadStream(apkPath).pipe(res);
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('APK noch nicht gebaut.');
    }
    return;
  }

  // Calendar
  if (pathname === '/api/calendar') {
    if (method === 'GET') { sendJson(res, req, db.getAllEvents()); }
    else if (method === 'POST') {
      const data = JSON.parse((await readBody(req)).toString());
      const id = db.createEvent(data);
      sendJson(res, req, { id, success: true });
    }
    return;
  }
  if (pathname.startsWith('/api/calendar/')) {
    const id = parseInt(pathname.split('/').pop());
    if (method === 'PUT') {
      const data = JSON.parse((await readBody(req)).toString());
      db.updateEvent(id, data);
      sendJson(res, req, { success: true });
    } else if (method === 'DELETE') {
      db.deleteEvent(id);
      sendJson(res, req, { success: true });
    }
    return;
  }

  // Photos
  if (pathname === '/api/photos' && method === 'GET') {
    sendJson(res, req, db.getAllPhotos());
    return;
  }
  if (pathname === '/api/photos/trash' && method === 'GET') {
    sendJson(res, req, db.getTrash());
    return;
  }
  if (pathname === '/api/photos/trash/empty' && method === 'POST') {
    const filenames = db.emptyTrash();
    for (const f of filenames) {
      const fp = path.join(photosDir, f);
      const tp = path.join(photosDir, 'thumb_' + f.replace(path.extname(f), '.webp'));
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
      if (fs.existsSync(tp)) fs.unlinkSync(tp);
    }
    sendJson(res, req, { success: true });
    return;
  }
  if (pathname.startsWith('/api/photos/restore/') && method === 'POST') {
    const id = parseInt(pathname.split('/').pop());
    db.restorePhoto(id);
    sendJson(res, req, { success: true });
    return;
  }
  if (pathname === '/api/photos/upload' && method === 'POST') {
    const body = await readBody(req);
    const ct = req.headers['content-type'] || '';
    if (ct.includes('multipart/form-data')) {
      const boundary = ct.split('boundary=')[1];
      const parts = parseMultipart(body, boundary);
      if (parts.length > 0) {
        const file = parts[0];
        const safeName = file.filename.replace(/[^a-zA-Z0-9._-]/g, '');
        const uniqueName = `${Date.now()}_${safeName}`;
        const fullPath = path.join(photosDir, uniqueName);
        fs.writeFileSync(fullPath, file.data);

        const thumbName = 'thumb_' + uniqueName.replace(path.extname(uniqueName), '.webp');
        await generateThumbnail(fullPath, path.join(photosDir, thumbName));

        const id = db.createPhoto({
          filename: uniqueName,
          title: safeName.split('.')[0],
          category: 'General',
          size: file.data.length
        });
        sendJson(res, req, { id, filename: uniqueName, success: true });
        return;
      }
    }
    sendJson(res, req, { error: 'Ungültiger Upload' }, 400);
    return;
  }
  if (pathname.startsWith('/api/photos/') && method === 'DELETE') {
    const id = parseInt(pathname.split('/').pop());
    db.trashPhoto(id);
    sendJson(res, req, { success: true });
    return;
  }

  // Mail
  if (pathname === '/api/mail' && method === 'GET') {
    const config = db.getMailConfig();
    let messages = db.getMailMessages();
    if (messages.length === 0) {
      messages = [
        { id: 1, sender: 'Aether Cloud <welcome@aether.local>', subject: 'Willkommen bei Aether Cloud!', body: 'Ihr privater Cloud-Server läuft. Kontakte, Kalender, Fotos und Mail sind verschlüsselt und über Ihren Cloudflare-Tunnel erreichbar.', date: new Date().toISOString().slice(0,19).replace('T',' '), is_read: 1 },
        { id: 2, sender: 'Sicherheit <security@aether.local>', subject: 'Ende-zu-Ende Datensicherheit', body: 'Ihre Daten werden ausschließlich lokal gespeichert. Der Cloudflare-Tunnel leitet verschlüsselten HTTPS-Verkehr direkt an dieses Gerät – ohne offene Router-Ports.', date: new Date().toISOString().slice(0,19).replace('T',' '), is_read: 0 }
      ];
    }
    sendJson(res, req, { config, messages });
    return;
  }
  if (pathname === '/api/mail/fetch' && method === 'POST') {
    try {
      const config = db.getMailConfig();
      if (!config.imap_host || !config.mail_user || !config.mail_pass) {
        sendJson(res, req, { error: 'IMAP nicht konfiguriert' }, 400);
        return;
      }
      const { ImapFlow } = require('imapflow');
      const client = new ImapFlow({
        host: config.imap_host,
        port: parseInt(config.imap_port) || 993,
        secure: true,
        auth: { user: config.mail_user, pass: config.mail_pass },
        logger: false
      });
      await client.connect();
      const lock = await client.getMailboxLock('INBOX');
      try {
        db.clearMailCache();
        let count = 0;
        for await (const msg of client.fetch('1:50', { envelope: true, source: true })) {
          if (count >= 50) break;
          const env = msg.envelope;
          const fromAddr = env.from && env.from[0] ? `${env.from[0].name || ''} <${env.from[0].address}>` : 'Unbekannt';
          let bodyText = '';
          if (msg.source) {
            const src = msg.source.toString();
            const bIdx = src.indexOf('\r\n\r\n');
            bodyText = bIdx > -1 ? src.slice(bIdx + 4, bIdx + 2004) : '';
          }
          db.createMailMessage({
            msg_uid: String(msg.uid),
            sender: fromAddr,
            subject: env.subject || '(Kein Betreff)',
            body: bodyText,
            date: env.date ? new Date(env.date).toISOString().slice(0,19).replace('T',' ') : '',
            is_read: 0
          });
          count++;
        }
      } finally { lock.release(); }
      await client.logout();
      sendJson(res, req, { success: true, count: db.getMailMessages().length });
    } catch (err) {
      sendJson(res, req, { error: `IMAP-Fehler: ${err.message}` }, 500);
    }
    return;
  }
  if (pathname === '/api/mail/send' && method === 'POST') {
    const data = JSON.parse((await readBody(req)).toString());
    const config = db.getMailConfig();
    if (config.smtp_host && config.mail_user && config.mail_pass) {
      try {
        const nodemailer = require('nodemailer');
        const transport = nodemailer.createTransport({
          host: config.smtp_host,
          port: parseInt(config.smtp_port) || 465,
          secure: (parseInt(config.smtp_port) || 465) === 465,
          auth: { user: config.mail_user, pass: config.mail_pass }
        });
        await transport.sendMail({
          from: config.mail_user,
          to: data.to,
          subject: data.subject,
          text: data.body
        });
      } catch (err) {
        sendJson(res, req, { error: `SMTP-Fehler: ${err.message}` }, 500);
        return;
      }
    }
    db.createMailMessage({
      sender: `Ich <${config.mail_user || 'local@aether.local'}>`,
      subject: `Gesendet: ${data.subject}`,
      body: data.body,
      date: new Date().toISOString().slice(0,19).replace('T',' '),
      is_read: 1
    });
    sendJson(res, req, { success: true });
    return;
  }
  if (pathname === '/api/mail/config' && method === 'POST') {
    const data = JSON.parse((await readBody(req)).toString());
    db.setMailConfig(data);
    sendJson(res, req, { success: true });
    return;
  }

  // Backup
  if (pathname === '/api/backup' && method === 'GET') {
    const backupDir = path.join(userDataPath, 'backups');
    const dest = db.createBackup(backupDir);
    const stat = fs.statSync(dest);
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': stat.size,
      'Content-Disposition': `attachment; filename="${path.basename(dest)}"`,
      ...corsHeaders(req)
    });
    fs.createReadStream(dest).pipe(res);
    return;
  }

  sendJson(res, req, { error: 'Nicht gefunden' }, 404);
}

module.exports = { createServer };
