# Post to Facebook Page: report (2026-12-13)

The Poster studio has a new section, "6. Post to Facebook": caption box, "Post to Facebook Page", a confirm step, and "Test connection". It stays hidden until the server has both settings below and the user is logged in.

## Settings (server only)

| Name | Value |
| --- | --- |
| `META_PAGE_ID` | the Page's number |
| `META_PAGE_ACCESS_TOKEN` | the **Page** token, not the user token |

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
| Production build | PASS | `npm run build` |

## Known limits

- **Any logged-in user can post to this one Page.** Sign-up is open on the live site, so remove the two settings after the demo or limit who may post.
- The hourly limit is kept in server memory. On Vercel a restart resets it, and each server copy counts separately.
- The new texts are in English only.
- Posting is by click only. There is no schedule and no customer's own Page yet.
