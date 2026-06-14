# Aether Fotos - Native Android App

Dieser Ordner enthält den Quellcode und die Architektur für die native Android-App von Aether Cloud.
Diese App dient einem einzigen Zweck: **Vollautomatisches Foto-Backup im Hintergrund.**

## Warum eine eigene App?
Browser (und damit Progressive Web Apps) verbieten aus Sicherheitsgründen den unsichtbaren Zugriff auf das Dateisystem des Nutzers. Ein echtes "Auto-Backup" wie bei Google Fotos ist daher nur mit einer nativen `.apk` möglich, die den Nutzer einmalig um die echte Android-Berechtigung `READ_MEDIA_IMAGES` bittet.

## Funktionsweise
1. Der Nutzer scannt beim ersten Start der App den QR-Code aus dem Aether Dashboard.
2. Die App speichert die HTTPS-Tunnel-URL (Ihre private Cloud).
3. Ein `WorkManager` (Hintergrunddienst) wacht alle paar Stunden auf, scannt den `MediaStore` nach neuen Fotos und lädt diese automatisch an `/api/photos/upload` hoch.

## Build-Anleitung für Entwickler
Da eine Android-App kompiliert werden muss, müssen Sie (der Entwickler) dies einmalig tun:
1. Öffnen Sie diesen Ordner (`mobile-app`) in **Android Studio**.
2. Bauen Sie die Release-APK (`Build -> Build Bundle / APK -> Build APK(s)`).
3. Kopieren Sie die fertige Datei `app-release.apk` in den Ordner `extraResources/` Ihres Electron-Projekts und nennen Sie sie `AetherFotos.apk`.
4. Wenn Nutzer künftig das Aether Dashboard öffnen, können sie die von Ihnen kompilierte APK direkt über `/api/apk` herunterladen.
