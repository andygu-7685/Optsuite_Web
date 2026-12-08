# USAF Registration

Focus scoring of USAF 1951 resolution targets, plus a web UI for uploading
images to the FastAPI analysis service. Scoring returns a `(group, element)` pair.
The Python scorer, models, and reference images live in `backend/usaf_registration/`;
the web app lives in `frontend/`.

The independent matched-filter reader from Aharoni-Lab/OptiSuite is vendored in
`backend/usaf_registration/matched_filter_reader/` at upstream commit
`be92f12189fa1c00b6f4ee570a6772c0b458a8c3`. Its Python entry point is
`analyze_image(image_path)` in that package. It is not yet selectable in the web
app; see [the website integration plan](docs/matched-filter-website-plan.md).

## Quick start

Windows (PowerShell), without GNU Make:

```powershell
.\dev.cmd
```

Use `.\dev.cmd backend` to start only the FastAPI backend. The launcher
installs Python dependencies, installs frontend dependencies if needed, then
opens a separate backend window and runs Vite in the current terminal.
Analysis uploads, overlays, and logs are saved under `backend/runtime-data/`
by default. Set `USAF_DATA_DIR` to use another location.

With GNU Make, Python 3, and Node installed, run from the repo root:

```bash
make
```

This creates `backend/.venv`, installs the Python and frontend dependencies, and
launches the frontend and FastAPI backend dev servers. Use `make backend` to
run only the backend. `make help` lists the other targets.

## Python scorer

macOS / Linux:

```bash
python3 -m venv backend/.venv && source backend/.venv/bin/activate
pip install -r backend/requirements.txt
```

Windows (PowerShell):

```powershell
py -m venv backend/.venv
backend\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
```

`itk-elastix` is an extra dependency, needed only when `PT_TRANSFORM = "elastix"`
in [backend/usaf_registration/constants.py](backend/usaf_registration/constants.py):

```bash
pip install itk-elastix
```

## Web frontend

The frontend uploads images to the FastAPI backend for analysis. To run just
the frontend (with the backend started separately):

```bash
cd frontend
npm install
npm run dev
```

In the Input panel, choose **Image flipped?** before analyzing. **Auto** keeps
orientation detection enabled; **Yes** and **No** use the selected orientation
throughout scoring. Changing this setting after an analysis requires running
Analyze again.

To recover an OptiSuite account, choose **Sign in → Forgot password?**. Signed-in
users can open **Settings** to change their email or password and delete their
account. In Supabase **Authentication → URL
Configuration**, add `http://localhost:5173/?recover=1` to the allowed redirect
URLs for local development, plus the equivalent URL for each deployed site.
The project URL in `frontend/.env` must be reachable for reset emails and
password changes to work.

Account deletion uses the authenticated `delete-account` Supabase Edge Function
in `supabase/functions/delete-account/`. Deploy it to the same Supabase project
before using **Delete my account**:

```bash
supabase login
supabase link --project-ref <your-project-ref>
supabase functions deploy delete-account
```

The function checks the signed-in user's current password, removes their saved
images through Storage, then deletes the Auth user. Supabase cascades the saved
reports through their `user_id` foreign key. Do not put an admin key in the
frontend environment file.

The standalone `backend/usaf_registration/export_model.py` script is retained for
manual ONNX exports. It is not part of the frontend build or startup flow.

With the Python venv above activated, run:

```bash
python backend/usaf_registration/export_model.py
```

To export a different checkpoint or destination:

```bash
python backend/usaf_registration/export_model.py --model backend/usaf_registration/models/<name>.pt --out <output-directory>
```

Other options: `--imgsz` (default 640), `--opset` (default 17), `--out`, and
`--no-simplify`.

### Project transfer

In **My projects**, select a saved analysis and use the **Export…** dropdown:

- **Profile** downloads the microscope settings captured with that analysis.
- **Characterization report** downloads the measurements, provenance, and raw
  result JSON without images.
- **Whole project** downloads a portable, versioned `.optsuite.json` file
  (`format: "optsuite.project"`, `version: 1`) with the report, profile snapshot,
  original image, and overlay image. Images are embedded as base64 so one file
  is enough to transfer the project.

Choose **Import project** in **My projects** to restore a whole-project file to
the signed-in account. Import creates a new project ID and preserves the analysis
date and data,
and reconnects a matching microscope profile or creates one from the snapshot.
The profile and report exports are JSON records for separate use; Import project
accepts only whole-project files. The original export remains intact; importing
the same file again creates another saved project. Project files can be up to
150 MB.

## Run the container stack

The Compose stack builds the FastAPI backend and a production frontend served
by Nginx. Nginx forwards `/api/` to the backend, so the browser uses the same
origin for both. One backend API process handles jobs; its process pool has two
analysis workers.

Copy the example Compose settings, then set your Supabase URL and publishable
key in the new root `.env` file before building the frontend:

```powershell
Copy-Item .env.example .env
docker compose up --build -d
```

Open `http://127.0.0.1:8080`. Use `docker compose logs -f` to inspect the
services and `docker compose down` to stop them. The named `analysis_data`
volume keeps uploaded images, overlays, and analysis logs across container
recreation. Do not run `docker compose down -v` unless you intend to delete
that data.

By default, the web container binds only to localhost. To reach it from
another machine, put a TLS reverse proxy in front of it or change
`WEB_BIND_ADDRESS` in the root `.env`. Before allowing public traffic, add
server-side authentication to the analysis API: the current upload endpoint
does not verify a Supabase user token. Job status also lives only in memory,
so a restart loses active job status and this stack must stay at one backend
API instance until job state is moved to a shared store.
