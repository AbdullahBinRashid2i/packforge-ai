# PackForge AI

PackForge AI is a Next.js App Router application for creating custom die-cut packaging, generating artwork, editing layers, previewing mockups and exporting print-ready designs.

## Product flow

1. Choose a packaging template or custom dimensions in `/create`.
2. Describe the product and generate an initial concept.
3. Refine artwork, text, layers and lighting in `/editor`.
4. Save and reopen work from `/projects`.
5. Preview and export the final design.

## Routes

| Route | Purpose |
| --- | --- |
| `/` | Landing page and authenticated navigation |
| `/login` | Email/password and Google authentication |
| `/signup` | Account creation and email confirmation guidance |
| `/create` | Guided packaging setup |
| `/editor` | AI and manual packaging editor |
| `/projects` | Saved projects, search, rename and delete |

## Local setup

```bash
npm install
npm run dev
```

Create `.env.local` from `.env.example` and add the Supabase URL and publishable key. Keep secrets out of Git. The app uses Supabase Auth and the `projects` table with row-level security so users can only access their own saved designs.

## Quality conventions

- Every async action exposes loading, success and error feedback.
- Destructive project actions require confirmation.
- Shared UI primitives live in `components/ui`.
- Production checks run with `npm run build` before pushing.
- AI and export endpoints validate requests server-side as well as in the browser.
