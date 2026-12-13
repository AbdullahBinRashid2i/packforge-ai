# Post to Facebook Page: report (2026-12-13)

Posting has its own page, `/post` ("Post" in the top bar): pick a saved project, check the caption, then "Post now" or "Schedule post", each with a confirm step. "Use in Post" in the Poster studio saves the poster with its project. Without all three settings below, the page says that Facebook is not connected. The tests below were run when posting was still inside the Poster studio.

## Settings (server only)

| Name | Value |
| --- | --- |
| `META_PAGE_ID` | the Page's number |
| `META_PAGE_ACCESS_TOKEN` | the **Page** token, not the user token |
| `META_PAGE_OWNER_EMAIL` | the login email of the only account that may post |

Put them in `.env.local` for local use, and in Vercel (then redeploy) for the live site. Never commit them.

## What differs from the prompt

- **Version v27.0, not v25.0.** Meta's current photo docs are for v27.0. v25.0 still works until July 2028.
- **`caption`, not `message`.** Meta's photo docs mark `message` as deprecated.
- **No public URL needed.** The image file is uploaded directly, as a JPEG up to 2048 px.

## Tests

Run the route checks again with `node scripts/test-facebook.mjs`. They post nothing.

| Test | Result | How it was checked |
| --- | --- | --- |
| Test connection, real Page | NOT RUN | No Page ID or token in `.env.local` |
| Post one poster to the demo Page | NOT RUN | Same reason |
| Test connection and posting, fake Facebook | PASS | Route script, and clicked through in the browser |
| Wrong token gives a friendly error | PASS | Fake token sent to the real Facebook server |
| Expired token, missing permission, network errors | PASS | Faked answers |
| No token in the browser | PASS | Not in any reply, header, log, page or browser file |
| No auto-post | PASS | Nothing sent after Generate, after the first click, or after Cancel. One post after "Yes, post" |
| Login required, also with `SKIP_API_AUTH=true` in production | PASS | Route script |
| 5 posts per hour per user | PASS | Route script |
| Caption box fills with the words on the poster and the front of the pack | PASS | `node scripts/test-caption.mjs`, and in the browser with a sample design. A caption the user typed is kept |
| Production build | PASS | `npm run build` |

## Known limits

- **Only the Page owner's account can post.** Everyone else, also Admin, sees the button locked, and the server refuses them.
- The hourly limit is kept in server memory. On Vercel a restart resets it, and each server copy counts separately.
- The new texts are in English only.
- Scheduling: once, or every day for 3 or 7 days, 10 minutes to 30 days ahead. Facebook keeps and publishes the posts, so the app needs no timer. Not tried on the real Page yet. A daily schedule repeats the same poster. Change or cancel a post on Facebook; the list in the app does not follow such changes.
- There is no customer's own Page yet.
