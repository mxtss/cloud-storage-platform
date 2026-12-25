# Cloud Based Media File Storage Service

A complete starter MVP for a cloud-style media/file storage service built with FastAPI, SQLAlchemy, and React + Vite.

## What Is Included

- Email/password authentication with JWT bearer tokens
- User profile endpoint
- Folder creation, nested folder browsing, rename, and soft delete
- File upload and download with metadata stored in the database
- Search across files and folders
- Star and unstar files or folders
- Trash, restore, and permanent delete for files/folders
- Sharing groundwork for user shares and public links
- React dashboard with sidebar views, upload, folder creation, search, share dialog, starred, and trash
- Rename and move files/folders, sortable grid/list views, and a per-user storage usage meter
- Configurable local or S3-compatible object storage
- PostgreSQL-compatible backend configuration
- Local disk storage for development
- Render and Vercel deployment notes
- `render.yaml` free-tier deployment blueprint for a static frontend and Python API

## Project Structure

```text
cloud-storage-mvp/
  backend/
    app/
      core/
      models/
      routes/
      schemas/
      services/
      utils/
      main.py
    tests/
    requirements.txt
    .env.example
  frontend/
    src/
      components/
      pages/
      services/
      styles/
    package.json
    .env.example
```

## Quick Start

### 1. Backend

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
uvicorn app.main:app --reload
```

The backend starts at `http://localhost:8000`.

By default, the starter uses SQLite so it runs immediately. For PostgreSQL, set `DATABASE_URL` in `backend/.env`, for example:

```env
DATABASE_URL=postgresql+psycopg2://postgres:postgres@localhost:5432/cloud_storage
```

### 2. Frontend

```bash
cd frontend
npm install
copy .env.example .env
npm run dev
```

The frontend starts at `http://localhost:5173`.

## Environment Variables

Backend:

- `DATABASE_URL`: SQLAlchemy connection string
- `SECRET_KEY`: JWT signing secret
- `ACCESS_TOKEN_EXPIRE_MINUTES`: access token lifetime
- `UPLOAD_DIR`: local upload directory
- `MAX_UPLOAD_MB`: maximum size of one uploaded file (default 50 MB)
- `STORAGE_QUOTA_MB`: per-user storage meter capacity (default 5000 MB)
- `STORAGE_BACKEND`: `local` (default) or `s3`
- `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT_URL`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`: S3-compatible storage configuration
- `BACKEND_CORS_ORIGINS`: comma-separated frontend origins

Frontend:

- `VITE_API_URL`: backend API base URL

## Deployment Notes

### Free deployment on Render + Supabase

This project includes a `render.yaml` Blueprint with a free Render static site and a free Render Python API. It connects to Supabase Free for Postgres and S3-compatible file storage, so user files are not written to Render's ephemeral filesystem.

1. Push this project to a Git provider and create a Supabase Free project. Stay on the Free plan and do not add a paid subscription or billing method.
2. In Supabase, create a **private** Storage bucket. Enable the S3 protocol and create server-side S3 keys. Copy the Postgres connection string, storage endpoint, project region, bucket name, access key, and secret key.
3. In Render, create a Blueprint from the repository and select the Free plan for both services. The Blueprint asks for `DATABASE_URL`, `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT_URL`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY`. Enter them as service secrets; never commit them.
4. The Blueprint configures the frontend API URL and CORS for the service names `cloudspace-web` and `cloudspace-api`. If Render assigns different names, update those URLs in the Blueprint and sync it again.
5. After deploy, open the static site URL and register a test account. Upload, preview, download, rename, move, and confirm the storage meter before sharing the URL.

The free-tier limits are small: Supabase Free currently includes 500 MB of database, 1 GB of file storage, and 5 GB of egress; inactive projects may pause after a week. Render Free web services sleep after 15 minutes idle, and Render's filesystem is ephemeral. Requests after sleep can take about a minute to wake. Keep the app's upload limit at 50 MB or lower. These limits make the setup appropriate for a personal demo, not reliable production storage.

Do not switch to paid plans or add paid resources to stay within the no-cost requirement. If a free quota is exceeded, the service may pause or block usage; it must not be upgraded automatically.

The `render.yaml` file is the deployment source of truth. The Render Blueprint deploys the API from `backend` and the Vite build output from `frontend/dist`.

## Incomplete Production Features

This starter remains an MVP. OAuth login, direct-to-object-storage uploads, file version history, activity logs, background malware scanning, and full team/workspace administration are future work. The displayed storage quota is informational and does not yet block uploads.

