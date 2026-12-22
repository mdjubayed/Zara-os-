# Zara OS — VS Code Setup & Build Guide

The project is now cleaned up (~4 MB source code without heavy temp videos/caches) so it opens smoothly in **VS Code**, builds fast, and pushes cleanly to **GitHub**.

---

## 1. Prerequisites
- [Node.js LTS](https://nodejs.org/) (v20 or v22 recommended)
- [Visual Studio Code](https://code.visualstudio.com/)
- Optional (for local PC automation): Python 3.10+ or built-in Windows host (`public/Zara-OS-Assistant.bat`)

---

## 2. Run Zara OS in VS Code
1. Open this folder in **VS Code** (`File -> Open Folder...`).
2. Open the Terminal (`Ctrl + \``) and install dependencies:
   ```bash
   npm install
   ```
3. Copy `.env.example` to `.env` and add your keys if needed:
   ```bash
   # Windows PowerShell
   Copy-Item .env.example .env

   # macOS / Linux
   cp .env.example .env
   ```
4. Start the full-stack app (Frontend + API + Live Voice WebSocket):
   ```bash
   npm run dev
   ```
5. Open **`http://localhost:3000`** in Chrome or Edge.

> You can also run builds directly via VS Code: `Ctrl + Shift + B` runs `npm run build`.

---

## 3. Build Production Bundle
```bash
npm run lint
npm run build
```
The compiled frontend is written to `dist/`.

To run the production server locally:
```bash
NODE_ENV=production npx tsx server.ts
```
*(On Windows PowerShell: `$env:NODE_ENV="production"; npx tsx server.ts`)*

---

## 4. Build Desktop Software (`.exe` / `.dmg` / `.AppImage`) with Electron
A secure Electron launcher is already included at `electron/main.cjs`.

1. Install Electron and Electron Builder as dev dependencies in VS Code:
   ```bash
   npm install -D electron electron-builder
   ```
2. Add `"main": "electron/main.cjs"` and a `"dist:win"` script to your local `package.json`:
   ```json
   "main": "electron/main.cjs",
   "scripts": {
     "electron:dev": "npm run build && electron .",
     "dist:win": "npm run build && electron-builder --win"
   }
   ```
   And add the `build` config to `package.json`:
   ```json
   "build": {
     "appId": "com.zaraos.desktop",
     "productName": "Zara OS",
     "files": [
       "dist/**/*",
       "electron/**/*",
       "server.ts",
       "server/**/*",
       "package.json",
       "node_modules/**/*"
     ],
     "win": {
       "target": "nsis",
       "icon": "public/pwa-512x512.png"
     }
   }
   ```
3. Run the desktop app or build the installer:
   ```bash
   npm run electron:dev
   npm run dist:win
   ```
   Your Windows `.exe` installer will appear inside the `release/` folder.

---

## 5. Enable Full Local Computer Control (Optional)
Run either helper on your PC so Zara OS can open desktop apps, control mouse/keyboard, read/write files, and take screenshots via `http://127.0.0.1:3847`:
- **Windows (Zero Python needed):** Double-click `public/Zara-OS-Assistant.bat`
- **Cross-Platform (Python):** Run `python public/zara_pc_agent.py`

---

## 6. Clean GitHub Push from VS Code (Optional)
Heavy folders (`node_modules/`, `.aistudio/`, `public/assets/aistudio/`, `dev-dist/`, `dist/`) are already excluded in `.gitignore`.
```bash
git init
git branch -M main
git add .
git commit -m "Zara OS clean release"
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
git push -u origin main
```
