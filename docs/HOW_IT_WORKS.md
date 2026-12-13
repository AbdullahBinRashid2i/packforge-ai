# How PackForge AI works (demo notes)

**One line:** PackForge AI turns a box size and a short description into a print-ready packaging design that you can edit, see in 3D, save and download.

## The demo in 6 steps

1. **Home page** (`/`). Click **Start designing**.
2. **Pick a box** (`/create`). Choose a die-cut shape (tuck-top, reverse tuck, glued bottom, cereal box, hanging box) and drag the length, width and height sliders. The 3D box on the right changes size live.
3. **Describe the product.** Type something like "golden butter biscuits for a home bakery", pick a style (Modern, Festive, Minimal, Kids, Premium) and optionally upload a logo and a product photo.
4. **AI designs the box** (`/editor`). The server asks the AI for a design plan and artwork, and the app offers 3 front layouts to choose from. The sides and back are built to match.
5. **Edit it** (Edit Mode). Add or change text, fonts and colours, move the logo, lock layers, undo and redo. The die-cut lines are locked so they never move. The 3D box folds the real die-cut with your design on it.
6. **Save and export.** Log in to save to **My projects**. **Export** downloads a PDF at the real flat size in mm (with or without cut lines), a PNG or an SVG. A print check warns about text over fold lines or blurry images.

## What happens behind the scenes

```
Browser (Next.js pages, Fabric.js canvas, three.js 3D box)
   |  fetch with the user's login token
   v
API routes on the server (app/api/...)
   |  login check -> size check -> rate limit -> input check
   v
lib/aiService.js      -> OpenAI / Gemini (keys stay on the server)
lib/dieCutService.js  -> die-cut templates API, or our own dieline generator
   |
Supabase: login + "projects" table (protected by Row Level Security)
```

- **Die-cuts:** `lib/dielines` draws real printable shapes for any size in mm. Cut lines are solid, fold lines are dashed.
- **AI artwork:** with no API key (or mock mode on) the app uses built-in sample designs, so the demo always works.
- **Saving:** the whole canvas is stored as JSON with a thumbnail. Opening a project restores it exactly.
- **Export:** jsPDF and svg2pdf make a PDF page the same size as the flat box.

## Safety and limits

- API keys never reach the browser. Only the server reads them.
- User B cannot open user A's project: Supabase Row Level Security checks the owner on every read, change and delete.
- Uploads must be PNG, JPG or SVG under 2 MB (logo) or 3 MB (product photo).
- Each account type has its own number of AI designs per day, counted in the database, plus a per-minute limit on the server. Admin has no limits.
- If the AI fails, the app says "AI is busy. You can still design with your own images." and keeps working.

## Who built what

- **Abdullah Bin Rashid:** project setup, editor and canvas, box shapes and die-cuts, AI artwork, export and preview, 3D box, Edit Mode, deployment.
- **Hammad Shahzad:** Supabase login and saved projects, security (API checks, rate limits, headers), loading and error states, accessibility, testing and polish, documentation.
