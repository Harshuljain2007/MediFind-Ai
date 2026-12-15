# MediFind AI — Smart Generic Medicine Availability Locator

MediFind AI is a centralized healthcare discovery platform connecting patients searching for generic medicines with participating pharmacies that maintain real-time stock and pricing information.

## Architecture Overview

This repository provides **both**:
1. **Standalone Python Flask + SQLAlchemy + MySQL 8.0 Backend (`/backend`)** — The full target academic production stack with normalized 12-table MySQL schema (`backend/schema.sql`), SQLAlchemy ORM (`backend/models.py`), JWT + Werkzeug authentication (`backend/routes/auth.py`), normalized active-ingredient composition matching (`backend/services/composition_matcher.py`), and Gemini AI assistant (`backend/services/gemini_service.py`).
2. **Live Preview Full-Stack Runtime (`/server.ts` + `/server/*`)** — Because the Google AI Studio sandbox container does not include a running MySQL server or `pip`, an Express + `node:sqlite` server mirrors the exact REST API contract on port `3000` so the interactive frontend, database persistence, authentication, OpenStreetMap discovery, CSV import/export, and Gemini AI assistant work live out of the box.

## Key Capabilities

- **Customer Discovery**: Search by generic name, brand reference, or normalized active pharmaceutical ingredient (API); filter by dosage form, strength, price range, and city/area/PIN; compare listed prices and stock freshness timestamps (`> 72h` flagged as *"Availability not recently confirmed"*).
- **Interactive Maps (Leaflet + OpenStreetMap)**: Permission-gated browser geolocation with manual city/area/PIN search fallback, radius filtering, distance calculation, and OpenStreetMap directions links.
- **Pharmacy Management Dashboard**: Add/edit medicines, update quantities (negative quantities blocked), mark unavailable, configure low-stock thresholds, receive low-stock notifications, import/export CSV inventory, and view anonymized search trends.
- **Administrator Governance Console**: First-run administrator claim or `ADMIN_PASSCODE` login, pharmacy license verification (approve/reject/suspend), user suspension, master medicine catalog & category management, database-backed analytics charts, and audit logs.
- **Gemini AI Assistant**: Powered by `gemini-4-hydrogen` via server-side API endpoints with strict medical safety guardrails (never diagnoses, prescribes, or recommends medication changes).

## Quick Start

### 1. Live Full-Stack Preview (Node.js + Express + Vite)

```bash
npm install
cp .env.example .env
# Set GEMINI_API_KEY in .env
npm run dev
```

Open `http://localhost:3000`.

### 2. Python Flask + MySQL Backend (`/backend`)

1. Install MySQL 8.0 and run the schema script:
   ```bash
   mysql -u root -p < backend/schema.sql
   ```
2. Create a Python virtual environment and install dependencies:
   ```bash
   cd backend
   python3 -m venv venv
   source venv/bin/activate
   pip install -r requirements.txt
   ```
3. Configure environment variables:
   ```bash
   export MYSQL_URI="mysql+pymysql://medifind_user:your_password@localhost:3306/medifind_ai"
   export JWT_SECRET="replace-with-a-32-byte-random-secret"
   export GEMINI_API_KEY="your-gemini-api-key"
   export ADMIN_PASSCODE="your-admin-passcode"
   ```
4. Initialize migrations and run Flask:
   ```bash
   flask --app app db init
   flask --app app db migrate -m "Initial MediFind AI schema"
   flask --app app db upgrade
   python app.py
   ```
   The Flask API listens on `http://localhost:5000`. Configure Vite proxy or `CORS_ORIGINS=http://localhost:3000` when connecting the React frontend directly to Flask.

### 3. Deploying Frontend to GitHub Pages

Do **not** set GitHub Pages to serve raw repository files from the root branch (browsers cannot run `/src/main.tsx` directly). Instead:
1. Push this repository (including `.github/workflows/deploy.yml`) to GitHub.
2. Open **Repository Settings → Pages → Build and deployment → Source** and select **GitHub Actions**.
3. Optional: Under **Settings → Secrets and variables → Actions → Variables**, set `VITE_API_BASE_URL` to your hosted Flask/Express backend URL (e.g. `https://your-medifind-api.onrender.com`) and include your GitHub Pages origin in `CORS_ORIGINS` on the backend.

## Demonstration Data Notice

All seeded medicines (15 generic entries) and pharmacies (5 outlets in Bengaluru) are clearly labeled `DEMO` and exist solely for academic demonstration. Never treat demonstration stock records as real-world availability.
