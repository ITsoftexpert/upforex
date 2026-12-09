# Upforex frontend

This folder (`upforex1-main`) is the current Angular frontend project. Open this folder directly in your editor; `src`, `package.json`, `angular.json` and the existing Git repository are at its root.

The latest frontend was moved here from `merged-upforex`. The previous root project, backend copies and old ZIP packages are preserved outside the project in the dated backup recorded in `START_HERE.txt`.

## Run locally

Use the Node version in `.nvmrc` (24.18.0).

```powershell
npm ci
npm run build:ssr
npm run serve:ssr
```

Open http://localhost:4000. Existing dependencies were preserved during the folder move; `npm ci` is for a fresh or clean installation.

For Angular development on port 4200, run `npm start` in a second terminal while the frontend SSR process on port 4000 provides the public blog gateway.

## Frontend files

- `src/`: Angular pages, styles, routes and reusable translation catalogs.
- `server.ts` and `server/`: frontend server-side rendering, public CMS read cache and HTTP policies. Keep these files for initial translated HTML and SEO.
- `scripts/` and `tests/`: frontend build, translation/SEO verification and tests.
- `devops/` and `Jenkinsfile.server`: frontend deployment configuration.
- `dist/`, `node_modules/`, `.angular/`, `tmp/` and `var/`: generated output, dependencies, build cache, verification evidence and frontend runtime cache.

The existing backend API remains a separate service. Authentication, admin and contact API configuration is preserved. No local backend source or backend deployment is required to build this frontend.

## Verification and deployment

Read [FRONTEND_ONLY_RELEASE.txt](FRONTEND_ONLY_RELEASE.txt) for SSR/CMS hosting requirements, [JENKINS_SERVER_SETUP.txt](JENKINS_SERVER_SETUP.txt) for the existing Jenkins workflow, and [SEO_SHEET_FIXES.txt](SEO_SHEET_FIXES.txt) for the reviewed SEO sheet changes.

`npm run build` also runs the full SSR build. `npm run build:browser` creates browser assets only. Production SEO requires the matching browser and SSR output under `dist/upforex_Frontend`.

Folder organization does not certify fresh live CMS translations, API availability or live PageSpeed. Existing dated reports retain their original validation scope. No Git push or live deployment is part of this cleanup.
