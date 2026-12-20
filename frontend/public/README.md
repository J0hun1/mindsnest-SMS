# Public Static Assets (`frontend/public/`)

Vite copies everything inside this folder verbatim into `frontend/dist/` at build time, served directly by Caddy at the site root (`/`).

Recommended folder layout:
- `logos/` — Official Mind's Nest Review Center Davao logos & favicon (e.g. `logos/mnrc-logo.png`, `logos/mnrc-mark.svg`) → referenced in code as `/logos/mnrc-logo.png`
- `images/` — Campus photos, review batch visuals, hero imagery → referenced as `/images/...`
- `brochures/` — Downloadable PNLE / RTLE PDF brochures & review schedules → referenced as `/brochures/...`
