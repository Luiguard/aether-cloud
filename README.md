# ☁️ Aether Cloud
**Ihre private, lokale Cloud für Fotos, Kalender, Kontakte und E-Mails.**

Aether Cloud ist ein kompromissloses, selbstgehostetes Cloud-System, das sich genauso magisch und flüssig anfühlt wie Google oder iCloud – mit dem entscheidenden Unterschied, dass **Ihre Daten Ihr Haus niemals verlassen.** Alles wird lokal auf Ihrem eigenen Rechner gespeichert.

![Lizenz](https://img.shields.io/badge/Lizenz-Non--Commercial-red.svg)

---

## ✨ Features
* **Magisches Setup:** Kein Fachwissen nötig. Ein 1-Klick Installer richtet den kompletten Server auf Ihrem Laptop oder PC ein.
* **Weltweiter Zugriff:** Durch eine sichere, automatisierte Cloudflare-Tunnel-Integration sind Ihre Daten weltweit verschlüsselt erreichbar, ohne Router-Ports freigeben zu müssen.
* **Fotos (Auto-Backup):** Vollautomatische Sicherung Ihrer Handy-Fotos im Hintergrund (Native Android App) oder blitzschneller Massen-Upload über die PWA.
* **E-Mail Client:** Eingebauter, lokaler E-Mail Client via sicheren App-Passwörtern (Google/Microsoft) – keine OAuth-Registrierungen nötig!
* **Kalender & Kontakte:** Wunderschöne, native Apps für alle Endgeräte.
* **Offline-Fähig:** Die mobilen Web-Apps (PWAs) funktionieren auch ohne Internetverbindung (Service Worker Caching).

## 🚀 Installation für Endnutzer
Sie benötigen keine Programmierkenntnisse, um Aether Cloud zu nutzen.
1. Gehen Sie auf die [Releases-Seite](#) und laden Sie sich den One-Click Installer herunter (`.exe` für Windows, `.deb` für Linux, `.dmg` für Mac).
2. Führen Sie die Datei aus.
3. Aether Cloud startet automatisch. Folgen Sie den simplen Anweisungen auf dem Bildschirm.

## 📱 Mobile Einrichtung
Öffnen Sie im Dashboard auf Ihrem Rechner den Menüpunkt **Geräte verbinden**. Scannen Sie mit Ihrem Handy die angezeigten QR-Codes, um die Apps (Fotos, Kontakte, Kalender, Mail) blitzschnell auf Ihrem Smartphone zu installieren.
Für echte "Power-User" gibt es dort zudem den Link zum Download der Android APK für echtes Hintergrund-Foto-Backup.

## 🛠 Für Entwickler (Build aus dem Quellcode)
Wenn Sie dieses Projekt selbst kompilieren wollen:

```bash
# 1. Repository klonen
git clone https://github.com/IHR-NAME/aether-cloud.git
cd aether-cloud

# 2. Abhängigkeiten installieren
npm install

# 3. Zum Testen starten
npm start

# 4. Installer generieren (One-Click Setup)
npm run build:win   # Für Windows .exe
npm run build:linux # Für Linux .deb / .AppImage
npm run build:mac   # Für macOS .dmg
```

*(Hinweis: Für den nativen Foto-Hintergrund-Upload kompilieren Sie die Android App im Ordner `mobile-app` via Android Studio und legen die `app-release.apk` als `AetherFotos.apk` in den Ordner `extraResources`.)*

## ⚖️ Lizenz (WICHTIG!)
Dieses Projekt ist unter der **AETHER CLOUD NON-COMMERCIAL LICENSE** lizenziert.
Das bedeutet:
- ✅ Sie dürfen den Code herunterladen, verändern und privat für sich selbst nutzen.
- ❌ **STRIKT VERBOTEN:** Sie dürfen diese Software **niemals** verkaufen, als Bezahldienst (SaaS) anbieten oder anderweitig monetarisieren.
Siehe [LICENSE](LICENSE) Datei für den genauen Wortlaut.
