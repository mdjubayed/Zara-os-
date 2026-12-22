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

## 4. Build Windows Software (`.exe`) Automatically via GitHub Actions
A ready-to-use GitHub Actions workflow is included at `.github/workflows/build-windows.yml` along with `electron-builder.yml` and the standalone Electron wrapper (`electron/main.cjs`).

1. Push this project to your GitHub repository (`main` or `master` branch).
2. Open your repository on GitHub and click the **Actions** tab.
3. Click **"Build Zara OS Windows Software"** (runs automatically on every push, or click **Run workflow** manually).
4. Once the green checkmark appears, scroll down to **Artifacts** and download **`Zara-OS-Windows-exe`**.
5. Inside the zip you will get both:
   - `Zara-OS-1.0.0-x64-nsis.exe` (Windows Installer)
   - `Zara-OS-1.0.0-x64-portable.exe` (Portable — runs without installing)

> No Node.js is required on the Windows PC where you run the `.exe` — the backend server is bundled into `dist-server/server.cjs` and runs inside Electron's embedded runtime.

### Local Desktop Build from VS Code (Optional)
```bash
npm run build
npx esbuild server.ts --bundle --platform=node --target=node20 --format=cjs --outfile=dist-server/server.cjs --external:vite
npm install --no-save electron electron-builder
npx electron-builder --win --x64 --config electron-builder.yml -c.extraMetadata.main=electron/main.cjs -c.extraMetadata.version=1.0.0
```
Your installers will appear inside `release/`.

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
