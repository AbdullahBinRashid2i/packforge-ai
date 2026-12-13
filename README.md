# PackForge AI

PackForge AI is a web app for designing printable packaging boxes. Pick a box shape and size, let AI design the artwork, edit text and logos on the real die-cut, check it in 3D, and download a print-ready PDF.

Built with Next.js (App Router), Tailwind CSS, Fabric.js, three.js, Supabase and OpenAI / Gemini.

Team project for Web Technologies by **Abdullah Bin Rashid** and **Hammad Shahzad**.

## How to run it

You need Node.js 22 or newer.

```bash
npm install
cp .env.example .env.local   # then fill in the keys you have
npm run dev                   # open http://localhost:3000
```

The app works with no keys at all: AI and die-cut calls fall back to built-in sample designs and saved templates. Add keys to switch them on:

| Variable | What it does |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Login, sign up and saved projects |
| `NEXT_PUBLIC_SITE_URL` | Your site address, used by Google login to come back |
| `USE_MOCK_AI=false` + `OPENAI_API_KEY` (or `GEMINI_API_KEY`) | Real AI artwork |
| `USE_MOCK_DIECUT=false` + `DIECUT_API_KEY` | Real die-cut templates API |

Create the database tables by running [`supabase/schema.sql`](supabase/schema.sql) in the Supabase SQL editor. Run `npm run build` before pushing to check that everything compiles.

## Pages

| Route | Purpose |
| --- | --- |
| `/` | Home page |
| `/create` | Guided setup: box shape and size, logo, product photo, description |
| `/editor` | The designer: AI Designer panel and full-screen Edit Mode |
| `/projects` | Your saved designs (open, rename, delete, search) |
| `/post` | Pick a saved project, check the caption, then post it to the Facebook Page or schedule it |
| `/login`, `/signup` | Email/password and Google login |

## What each folder does

| Folder | Contents |
| --- | --- |
| `app/` | Pages and the API routes (`app/api/ai`, `diecut`, `mockup3d`, `relight`) |
| `components/` | React parts: editor canvas, workspace, layers panel, export and preview windows, 3D box |
| `components/ui/` | Small shared pieces: buttons, form fields, messages, icons, shape previews |
| `lib/` | Logic without UI: AI service, die-cut service, palettes, fonts, patterns, upload checks |
| `lib/dielines/` | Draws printable die-cut shapes for any size in mm |
| `lib/layouts/` | Builds the front, back and side panel designs |
| `lib/security/` | Login check, account limits, rate limit and input checks for the API routes |
| `lib/supabase/` | Supabase client for the browser |
| `public/templates/` | Saved die-cut SVGs (cut lines solid, fold lines dashed) |
| `public/samples/`, `public/mockups/` | Sample artwork for mock mode and box photos for the preview |
| `supabase/` | Database table and security rules |
| `docs/` | Demo notes ([How it works](docs/HOW_IT_WORKS.md)) and editor API notes |
| `scripts/` | Helper script that rebuilds the template SVGs |

## Security

- API keys are only read on the server and are never sent to the browser.
- AI and die-cut routes need a logged-in user, check input size, and are rate limited.
- Supabase Row Level Security means a user can only read, change or delete their own projects.
- Every new user gets a Free row in `subscriptions`. Users can read their account type but not change it.
- Uploads accept PNG, JPG or SVG only, up to 2 MB for logos and 3 MB for product photos.
- Account types: Free (10 AI designs a day, 5 saved designs), Premium (50 and 50, Facebook posting), Pro (200, no saved limit, Facebook posting) and Admin (no limits). The numbers are in the Supabase table `plans`, and the database checks them. For now only the owner of the connected Facebook Page (`META_PAGE_OWNER_EMAIL`) can post, not even Admin.

Exported files are drafts. A print shop must check them before printing.
