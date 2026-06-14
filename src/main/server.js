const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

const db = require('./database');

let photosDir = '';
let rendererDir = '';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.gif': 'image/gif',
};

function sendJson(res, data, status = 200) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

function serveStatic(res, filePath) {
  if (!fs.existsSync(filePath)) { res.writeHead(404); res.end(); return; }
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME[ext] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': mime,
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
  });
  fs.createReadStream(filePath).pipe(res);
}

function parseMultipart(body, boundary) {
  const parts = body.toString('binary').split('--' + boundary);
  for (const part of parts) {
    if (part.includes('filename=')) {
      const headerEnd = part.indexOf('\r\n\r\n');
      if (headerEnd === -1) continue;
      const headers = part.slice(0, headerEnd);
      const fnMatch = headers.match(/filename="([^"]+)"/);
      const filename = fnMatch ? fnMatch[1] : 'upload.jpg';
      let fileData = part.slice(headerEnd + 4);
      if (fileData.endsWith('\r\n')) fileData = fileData.slice(0, -2);
      return { filename, data: Buffer.from(fileData, 'binary') };
    }
  }
  return null;
}

function createServer(port, userDataPath, tunnelModule) {
  photosDir = path.join(userDataPath, 'photos');
  if (!fs.existsSync(photosDir)) fs.mkdirSync(photosDir, { recursive: true });

  const isDev = !process.resourcesPath || process.resourcesPath.includes('node_modules');
  rendererDir = isDev
    ? path.join(__dirname, '..', 'renderer')
    : path.join(__dirname, '..', 'renderer');

  const server = http.createServer(async (req, res) => {
    const parsed = url.parse(req.url, true);
    const pathname = parsed.pathname;

    // CORS
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      });
      res.end();
      return;
    }

    // Static: photos
    if (pathname.startsWith('/photos/')) {
      const filename = path.basename(pathname);
      serveStatic(res, path.join(photosDir, filename));
      return;
    }

    // Static: PWA pages, manifests, icons, sw.js
    if (pathname.startsWith('/pwa/') || pathname.startsWith('/manifests/') || pathname.startsWith('/icons/') || pathname === '/sw.js') {
      const relPath = pathname === '/sw.js' ? 'pwa/sw.js' : pathname.slice(1);
      serveStatic(res, path.join(rendererDir, relPath));
      return;
    }

    // Static: setup
    if (pathname.startsWith('/setup/')) {
      serveStatic(res, path.join(rendererDir, pathname.slice(1)));
      return;
    }

    // Root → index.html
    if (pathname === '/' || pathname === '/index.html') {
      serveStatic(res, path.join(rendererDir, 'index.html'));
      return;
    }

    // API routes
    if (pathname.startsWith('/api/')) {
      try {
        await handleApi(req, res, pathname, parsed, tunnelModule, port, userDataPath);
      } catch (err) {
        sendJson(res, { error: err.message }, 500);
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

  // Status
  if (pathname === '/api/status' && method === 'GET') {
    const st = tunnel.getStatus();
    sendJson(res, st);
    return;
  }

  // Setup: Login
  if (pathname === '/api/setup/login' && method === 'POST') {
    const loginUrl = await tunnel.startLogin();
    sendJson(res, { success: true, url: loginUrl });
    return;
  }

  // Setup: Quick Tunnel
  if (pathname === '/api/setup/quick' && method === 'POST') {
    const tunnelUrl = await tunnel.startQuickTunnel(port);
    sendJson(res, { success: !!tunnelUrl, url: tunnelUrl });
    return;
  }

  // Setup: Named Tunnel
  if (pathname === '/api/setup/create' && method === 'POST') {
    const body = JSON.parse((await readBody(req)).toString());
    const domain = body.domain;
    if (!domain) { sendJson(res, { error: 'Domain fehlt' }, 400); return; }
    const tunnelUrl = await tunnel.startNamedTunnel(port, domain, userDataPath);
    sendJson(res, { success: !!tunnelUrl, url: tunnelUrl });
    return;
  }

  // Setup: Stop
  if (pathname === '/api/setup/stop' && method === 'POST') {
    tunnel.stopTunnel();
    sendJson(res, { success: true });
    return;
  }

  // Contacts
  if (pathname === '/api/contacts') {
    if (method === 'GET') {
      sendJson(res, db.getAllContacts());
    } else if (method === 'POST') {
      const data = JSON.parse((await readBody(req)).toString());
      const id = db.createContact(data);
      sendJson(res, { id, success: true });
    }
    return;
  }
  if (pathname.startsWith('/api/contacts/')) {
    const id = parseInt(pathname.split('/').pop());
    if (method === 'PUT') {
      const data = JSON.parse((await readBody(req)).toString());
      db.updateContact(id, data);
      sendJson(res, { success: true });
    } else if (method === 'DELETE') {
      db.deleteContact(id);
      sendJson(res, { success: true });
    }
    return;
  }

  // Serve APK download
  if (pathname === '/api/apk' && method === 'GET') {
    const apkPath = app.isPackaged 
      ? path.join(process.resourcesPath, 'AetherFotos.apk')
      : path.join(__dirname, '..', '..', '..', 'mobile-app', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
      
    if (fs.existsSync(apkPath)) {
      const stat = fs.statSync(apkPath);
      res.writeHead(200, {
        'Content-Type': 'application/vnd.android.package-archive',
        'Content-Length': stat.size,
        'Content-Disposition': 'attachment; filename="AetherFotos.apk"'
      });
      const stream = fs.createReadStream(apkPath);
      stream.pipe(res);
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('APK noch nicht gebaut. Bitte folgen Sie den Entwickler-Anweisungen, um die APK zu generieren.');
    }
    return;
  }

  // Calendar
  if (pathname === '/api/calendar') {
    if (method === 'GET') {
      sendJson(res, db.getAllEvents());
    } else if (method === 'POST') {
      const data = JSON.parse((await readBody(req)).toString());
      const id = db.createEvent(data);
      sendJson(res, { id, success: true });
    }
    return;
  }
  if (pathname.startsWith('/api/calendar/')) {
    const id = parseInt(pathname.split('/').pop());
    if (method === 'PUT') {
      const data = JSON.parse((await readBody(req)).toString());
      db.updateEvent(id, data);
      sendJson(res, { success: true });
    } else if (method === 'DELETE') {
      db.deleteEvent(id);
      sendJson(res, { success: true });
    }
    return;
  }

  // Photos
  if (pathname === '/api/photos' && method === 'GET') {
    sendJson(res, db.getAllPhotos());
    return;
  }
  if (pathname === '/api/photos/upload' && method === 'POST') {
    const body = await readBody(req);
    const ct = req.headers['content-type'] || '';
    if (ct.includes('multipart/form-data')) {
      const boundary = ct.split('boundary=')[1];
      const parsed = parseMultipart(body, boundary);
      if (parsed) {
        const safeName = parsed.filename.replace(/[^a-zA-Z0-9._-]/g, '');
        const uniqueName = `${Date.now()}_${safeName}`;
        fs.writeFileSync(path.join(photosDir, uniqueName), parsed.data);
        const id = db.createPhoto({
          filename: uniqueName,
          title: safeName.split('.')[0],
          category: 'General',
          size: parsed.data.length
        });
        sendJson(res, { id, filename: uniqueName, success: true });
        return;
      }
    }
    sendJson(res, { error: 'Ungültiger Upload' }, 400);
    return;
  }
  if (pathname.startsWith('/api/photos/') && method === 'DELETE') {
    const id = parseInt(pathname.split('/').pop());
    const filename = db.deletePhoto(id);
    if (filename) {
      const fp = path.join(photosDir, filename);
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
    }
    sendJson(res, { success: true });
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
    sendJson(res, { config, messages });
    return;
  }
  if (pathname === '/api/mail/send' && method === 'POST') {
    const data = JSON.parse((await readBody(req)).toString());
    db.createMailMessage({ sender: 'Ich <local@aether.local>', subject: `Gesendet: ${data.subject}`, body: data.body, date: new Date().toISOString().slice(0,19).replace('T',' '), is_read: 1 });
    sendJson(res, { success: true });
    return;
  }
  if (pathname === '/api/mail/config' && method === 'POST') {
    const data = JSON.parse((await readBody(req)).toString());
    db.setMailConfig(data);
    sendJson(res, { success: true });
    return;
  }

  sendJson(res, { error: 'Nicht gefunden' }, 404);
}

module.exports = { createServer };
