# PocketOps — API Testing Workbench

A full-stack web app for creating, organizing, and executing API requests with environment variables, history tracking, and bug reporting.

---

## Project Structure

```
PocketOps Web App (MCA sem1)/
├── backend/     ← Django REST API  (can live anywhere)
└── frontend/    ← Static HTML/CSS/JS  (served independently)
```

The two parts are **fully independent**. The frontend communicates with the backend only via HTTP at `http://127.0.0.1:8000`. Moving the backend folder to another directory has no effect on the frontend, and vice versa.

---

## Running Locally

### 1 — Start the Backend (Django)

```bash
cd backend
venv\Scripts\activate          # Windows
python manage.py runserver     # starts at http://127.0.0.1:8000
```

If you've moved the backend folder, just `cd` to its new location — no other change needed.

### 2 — Start the Frontend

Serve the `frontend/` folder from any static file server. The simplest option (Node.js required):

```bash
cd frontend
npx serve -l 3000 .
```

Then open **http://localhost:3000/login.html**

Alternatively use VS Code Live Server (port 5500 is pre-configured in CORS).

---

## Demo Account

```
Username : demo
Password : Demo@1234
```

Pre-loaded with:
- 1 workspace
- 2 environments (Development + Production)
- 2 collections (JSONPlaceholder + HTTPBin) with 12 saved requests
- 4 history entries
- 3 bug reports

---

## Running Tests

```bash
cd backend
python manage.py test --verbosity=2
```

56 tests covering auth, workspaces, collections, requests, environments, history, and bug reports.

---

## Seeding / Resetting Demo Data

```bash
cd backend
python seed_demo.py
```

Safe to run multiple times — uses `get_or_create` throughout.

---

## Supported Frontend Origins (CORS)

The backend allows requests from these origins out of the box:
- `http://127.0.0.1:3000` / `http://localhost:3000`
- `http://127.0.0.1:5500` / `http://localhost:5500`
- `http://127.0.0.1:8080` / `http://localhost:8080`

To add another port, edit `ALLOWED_ORIGINS` in `backend/config/middleware.py` and `CSRF_TRUSTED_ORIGINS` in `backend/config/settings.py`.
