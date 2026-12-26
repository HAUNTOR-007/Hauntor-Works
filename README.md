# HAUNTOR WORKS (/Dev. Space) — Personal Software Studio & Digital Products Platform

HAUNTOR WORKS is an independent technology and development platform focused on building innovative software, creative digital experiences, and practical solutions. From web development to custom applications and personal projects, HAUNTOR WORKS transforms ideas into reality through creativity, technology, and innovation.

Built as a static, database-free personal software studio website and digital application distribution platform using **HTML5, CSS3, and Vanilla JavaScript**.

---

## Folder Structure

```
/
├── assets/
│   ├── apps/              # Application installers & binaries (.apk, .exe, .msi, .zip)
│   ├── documents/         # Documentation, PDFs, manuals, and specs (.pdf, .docx, .txt, .md)
│   ├── icons/             # Favicon SVG
│   ├── images/            # Profile portrait
│   ├── products/          # Application icons & cover visuals
│   └── screenshots/       # Project previews & CMS-uploaded screenshots
├── cms/                   # Zoryxa-style Git-backed Publishing Studio & Decap CMS
├── css/                   # Source CSS + compiled app.min.css
├── data/                  # Static JSON catalogs (products, projects, reviews, skills, studio)
├── js/                    # Modular source JS + compiled *.min.js bundles
├── pages/                 # products.html, product-details.html, projects.html, about.html
├── scripts/build.mjs      # Zero-dependency production minifier & dist/ bundler
├── index.html             # Homepage
├── 404.html               # Custom 404 page
├── robots.txt
├── sitemap.xml
├── vercel.json            # Vercel build & caching headers
└── netlify.toml           # Netlify build & caching headers
```

---

## Running Locally

- **HTTP Server (recommended for CMS Local Folder Sync)**:
  ```bash
  python -m http.server 8080
  ```
  Open `http://localhost:8080/index.html`.
- **Direct File Opening (`file://`)**: Public pages also work when opened directly thanks to `js/static-data.min.js` built by `node scripts/build.mjs`.

---

## Deploying to Vercel

`vercel.json` is preconfigured with:
- **Build Command**: `node scripts/build.mjs`
- **Output Directory**: `dist` (serves stripped HTML, minified `.min.css`/`.min.js` bundles, `data/*.json`, `assets/*`, and `cms/*` without exposing unminified source files)
- **APK Download Headers**: Serves `/assets/apps/*.apk` with `application/vnd.android.package-archive` and `/assets/documents/*.pdf` with `application/pdf`.

### Option A: Deploy via Vercel CLI
```bash
npm i -g vercel
vercel --prod
```

### Option B: Deploy via GitHub + Vercel
1. Push this repository to GitHub (note: `assets/apps/trackone.apk` is `51.5 MB` — GitHub allows files up to `100 MB` with a soft warning above `50 MB`; for larger binaries, upload via GitHub Releases inside `cms/index.html`).
2. Import the repository in **Vercel → New Project** (Vercel automatically reads `vercel.json`).
3. Click **Deploy**.

---

## Publishing Apps & Projects (`/cms/index.html`)

Open `/cms/index.html` (or `/cms` on Vercel) to add, edit, or remove applications and projects:
1. Connect with your **GitHub Repository + Fine-Grained Personal Access Token** (`Contents: Read & Write`, stored strictly in session memory) or **Local Project Folder** (Chromium on `localhost`/HTTPS).
2. Use **App Publisher Wizard** (5 steps) or **Projects** tab to upload icons, screenshots, and `.exe`/`.msi`/`.apk`/`.zip`/`.pdf` binaries (via GitHub Releases) and publish directly to `data/products.json` / `data/projects.json`.
3. Update `robots.txt` and `sitemap.xml` with your live `.vercel.app` or custom domain after deployment.
