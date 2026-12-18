# India FM Dial page

`fm-dial.html` + `css/fm-dial.css` + `js/fm-dial.js` + `js/fm-dial-stations.js`. A transistor-radio
page: pick an Indian city, turn the FM dial, and when the needle lands on a station's frequency it plays
that station's live internet stream, with static in between. Linked from the Experiments page
(`js/experiments-data.js`). Ported from the standalone `india-fm-dial` project (plain HTML/CSS/JS, no
build step); the original folder's `CLAUDE.md` has the full design notes.

**It isn't a real FM receiver.** Each frequency is matched to a stream from the open
[Radio Browser](https://www.radio-browser.info/) directory. Don't describe it as tuning FM signals.

## Files
- `js/fm-dial-stations.js`: `window.CITIES`, per-city lineups as `[freq, displayName, searchTerms]`.
  Written from memory and **not verified**. Check an entry against a current source before trusting or
  adding to it, and don't guess to fill gaps.
- `js/fm-dial.js`: dial drawing, drag/wheel/key tuning, Web Audio static, stream lookup and playback,
  the two lists.
- `css/fm-dial.css`: its own styles (not `css/tokens.css`). Light/dark via `light-dark()` tokens.
- Logo: `images/icons/experiments/fm-dial.svg` and `fm-dial-256.png`. Share image: `images/fm-dial/og.jpg`
  (a 1200×630 headless-Chrome screenshot of `fm-dial.html?embed=1`).

## HTTPS (the site is served over https)
Browsers block `http://` audio on an https page. Many Indian streams are http-only, so on https
(`location.protocol === 'https:'`) the page only uses streams whose `url_resolved` starts with
`https:`, both for dial stations and the "All Indian online stations" list (it fetches 200 rows and keeps
the first 60 playable ones). A station with only http streams shows "This station only streams over
http, which this secure site can't play". On `localhost` every stream is used.

Checked on 18 Dec 2026: every station has an https stream except Big FM (all cities), and a few with no
directory match at all (e.g. Radio City in Delhi/Chennai/Hyderabad, Ishq FM, Radio One, Friends FM).

## Other constraints
- Audio must start from a click, so there's a Power button. Keep `AudioContext` creation inside a click handler.
- `localStorage` keys `fm_city`, `fm_freq`, `fm_vol`, wrapped in try/catch.
- Directory values (names, tags, favicons) are untrusted: always pass them through `esc()` before
  putting them into HTML.
- Stream clicks are reported to `/json/url/{uuid}`, as Radio Browser asks clients to do.
