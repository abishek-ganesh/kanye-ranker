# CLAUDE.md

Hi! This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Shipping (read before you push)

Vercel's free plan allows 100 deployments a day, counted across every project in the account, and a build that is cancelled by an Ignored Build Step still counts. So nothing builds on Vercel except a release, and a release carries everything merged since the last one.

1. **Check locally.** `npm test`, plus the Playwright specs for what you changed. Neither needs secrets. The project has no lint or type check. To look at a page, run it locally (see Development Notes); there are no Vercel previews.
2. **Push once per pull request, when the work is finished.** Commit as often as you like. GitHub Actions runs the unit and E2E tests (`ci.yml`) and a Vercel-style build with no secrets (`checks.yml`) on the pull request.
3. **Merge when the checks pass.** Merging to `main` deploys nothing. Report it as "merged, goes live with the next release", never as "live".
4. **Do not release after a merge.** The release is scheduled at 10:15 and 22:15 UTC (2:15 AM and 2:15 PM Pacific, an hour later in summer), though GitHub can start it hours late. It makes no deployment when `main` has nothing new and the site is up to date.

### Releasing

A release moves the `live` branch up to `main`, fast-forward only. Vercel builds `live`, and only `live`, as one production deployment.

- Scheduled: `.github/workflows/release.yml`, twice a day.
- By hand: "Run workflow" at https://github.com/abishek-ganesh/kanye-ranker/actions/workflows/release.yml, or `npm run release` from any checkout.
- Release outside the schedule only when Abishek asks for one, or for an urgent fix (the live site is broken). For an urgent fix, merge it and release straight away.
- Never commit to `live`, and never force-push it by hand. It only ever points at a commit that is on `main`.
- What is waiting: https://github.com/abishek-ganesh/kanye-ranker/compare/live...main, or `git fetch origin && git log --oneline origin/live..origin/main`.

**How a release is confirmed.** https://www.kanyeranker.com/version returns the commit the site was built from (`VERCEL_GIT_COMMIT_SHA`, `api/version.js`) and nothing else. Do not use GitHub deployment records for this, because Vercel may not leave any. The release job (`scripts/release-live.sh`) goes by that page:

- After moving `live`, it waits up to 40 minutes for the site to answer with the new commit, and fails if it never does. Vercel holds the build until CI passes on `main`, so a release right after a merge takes as long as CI.
- If `live` already equals `main` but the site answers with an older commit, it waits 15 minutes in case a build is still running, then deletes `live` and pushes it again at the same commit. This is the only time `live` is deleted.
- If the page gives no commit at all when there is nothing new to release, it changes nothing and warns.

`npm run release` only pushes. Check `/version` afterwards; the next scheduled run repairs a release that Vercel missed. After an Instant Rollback on Vercel, disable the release workflow until the fix is merged, or the next run pushes `live` again.

GitHub pauses scheduled workflows in a public repo after 60 days without activity. If releases stop running, turn the workflow back on from its Actions page.

### The settings behind it

- Vercel, Settings, Environments: Production tracks the branch `live`. Preview deployments are disabled, so no other branch builds.
- `vercel.json` turns Git deployments off for `main` and `claude/**` as a second guard, and routes `/version`. It must never list `live`.
- Do not add an Ignored Build Step to save builds. Vercel counts a cancelled build as a deployment.

## Project Overview

This is a Kanye West Song Ranking App: an HTML-based web application that uses an ELO rating system to rank Kanye West songs through pairwise comparisons. Live at www.kanyeranker.com (custom domain configured in Vercel; the `CNAME` file is a leftover from GitHub Pages).

## Tech Stack

- **Frontend**: Pure HTML5, CSS3, and Vanilla JavaScript (no framework, no build step); all scripts load via plain `<script>` tags in `index.html`
- **Two serverless functions** (Vercel, Node, CommonJS): `api/taste.js` calls the Claude API for the taste card, and `api/version.js` returns the deployed commit. Everything else is client-side; there is no database
- **External Services**:
  - Claude API (`claude-sonnet-5-5`, via `@anthropic-ai/sdk`) for the taste card
  - YouTube embeds (iframe) for song clips
  - EmailJS (CDN) for the feedback form
  - Google Analytics 4 and Microsoft Clarity
- **Image export**: native Canvas 2D API (`js/export.js`), no html2canvas
- **Runtime dependencies** (taste card function only): `@anthropic-ai/sdk`, `zod`
- **Dev/test only**: Jest + jsdom (unit), Playwright (E2E), `http-server` (used by Playwright)

## Project Structure

```
kanye-ranker/
├── index.html                  # Single page: landing, comparison, results screens
├── albums/index.html           # /albums: static page for the album ranker (list, how it works); START opens /?mode=albums
├── serve.py                    # Local dev server, static only (python3 serve.py, port 8000)
├── api/
│   ├── taste.js                # POST /api/taste: Vercel function for the taste card (origin check, validation, error mapping)
│   ├── version.js              # GET /version: the deployed commit, polled by the release workflow
│   └── _lib/                   # Underscore: not routed. taste.js (prompt, Claude call, fallback card), card-check.js (drops card lines whose numbers do not match the list), ye-references.js (lyrics, skits and sayings the model may riff on)
├── robots.txt, sitemap.xml, llms.txt   # llms.txt: plain-text summary for AI crawlers
├── 3a895aad7da92bea2cf467869d9fa77e.txt    # IndexNow key file (public; must match INDEXNOW_KEY in indexnow.yml)
├── vercel.json                 # Turns Git deployments off for main and claude/**, routes /version (see Shipping); must never list `live`
├── .vercelignore               # Keeps tests/, scripts/, CLAUDE.md, .env* etc. off the live site
├── CNAME                       # Leftover from GitHub Pages
├── package.json                # Test scripts, plus the taste card function's two dependencies
├── jest.config.js
├── playwright.config.js
├── css/
│   ├── style.css
│   ├── animations.css
│   ├── features.css
│   ├── ui-clarity.css
│   ├── dark-mode.css
│   ├── feedback.css
│   ├── mobile-override.css
│   ├── milestone-progress.css
│   ├── song-request.css
│   ├── globe-stage.css         # Landing globe stage band, beams, callout
│   ├── tier-list.css           # Tier list screen, results entry button, move bar, video overlay
│   ├── album-mode.css          # "Rank albums instead" button (bottom right of the globe stage, below it on phones), album-mode comparison cards
│   ├── albums-page.css         # The /albums page
│   └── taste-card.css          # Taste card section on song results
├── js/
│   ├── app.js                  # KanyeRankerApp: pairing algorithm, choice handling, results, album ranking
│   ├── app-init.js             # Boots the app on window load (waits for video links)
│   ├── elo.js                  # EloRating: dynamic K, comparison/skip history, confidence
│   ├── ui.js                   # Screens, song cards, progress bar, results rendering
│   ├── utils.js                # KanyeUtils shared helpers (error handling, video entry lookup, Spotify links, tracklist text, songOrder)
│   ├── back-button.js          # Undo last comparison
│   ├── song-request.js         # SongRequestQueue (queue logic)
│   ├── song-request-ui.js      # Request button, badge, search drawer/sheet
│   ├── tier-list.js            # TierListCore: S-D buckets, pinned moves, reveal order (pure, unit tested)
│   ├── tier-list-ui.js         # Tier list screen: reveal, tap-to-move, share image/video
│   ├── tier-list-export.js     # TierListExport: 1080x1920 canvas frames, PNG, MediaRecorder reveal video
│   ├── album-ranker.js         # AlbumRankerCore: album mode pairing + album Elo, undo (pure, unit tested)
│   ├── taste-core.js           # TasteCore: eras, tones, request builder; shared by the browser and api/ (pure, unit tested)
│   ├── taste-card.js           # Taste card UI on song results: tone buttons, card, cache, regenerate, share
│   ├── taste-card-export.js    # TasteCardExport: 1080x1920 share image of the card
│   ├── globe-stage.js          # Landing globe stage: GlobeStageCore (scene timeline) + canvas dome renderer
│   ├── video-loader.js         # Loads data/video-links.json into window.videoLinks
│   ├── youtube-preview-fallback.js  # "Watch" button + YouTube modal + clip labels
│   ├── export.js               # Canvas image generation for results
│   ├── share-integrated.js     # Share flow (Web Share API, clipboard, download)
│   ├── share-incentive-simple.js    # Results insights panels
│   ├── album-colors.js         # Per-album color/font theming
│   ├── kanye-messages.js       # Themed copy (loading, results headers)
│   ├── kanye-quotes.js         # Rotating quote section; the list is also required by api/ for the card's real quote
│   ├── theme-manager.js        # Dark mode
│   ├── settings-menu.js
│   ├── feedback.js             # Feedback modal (EmailJS)
│   ├── analytics.js            # GA4 event tracking wrapper
│   └── analytics-config.js     # Internal-traffic exclusion
├── data/
│   ├── songs.json              # 17 albums, 198 songs
│   └── video-links.json        # Song title -> YouTube ID (or {id, label})
├── assets/
│   ├── album-covers/
│   ├── goat.jpeg, goat_circle.png (favicon, 192px), goat_touch.png (iOS icon, 180px), kanyealbums.jpg (social preview)
│   ├── stage/                  # earth.jpg, moon.jpg: NASA public-domain textures for the globe stage
├── scripts/                    # One-off data maintenance scripts (see scripts/README.md); dev-server.js serves the site plus /api/taste locally; release-live.sh is the release job
├── tests/
│   ├── setup.js                # Jest setup: mocks + loads source files into jsdom
│   ├── fixtures/test-data.js
│   ├── unit/                   # Jest: elo, pairing, results, song-request, undo, seo, globe-stage, listen, tier-list, tier-list-export, album-ranker, taste-core, taste-api, taste-check and version (Node environment), taste-card-export
│   └── e2e/                    # Playwright: app-flow, button-regression, mobile, song-request, globe-stage, tier-list, album-mode, taste-card (shared helpers in fixtures.js)
└── docs/                       # Gitignored, local only
    ├── ROADMAP.md
    ├── ALGORITHMS.md
    ├── TESTING.md
    └── archive/
```

## Key Implementation Details

### ELO Rating System
- Initial rating: 1500 for all songs (`initialRating` in songs.json)
- Dynamic K-factor per song, based on that song's prior comparisons: 48 (fewer than 3), 32 (3 to 6), 16 (7+). The `k = 32` constructor argument is stored but not used for updates.
- Ratings are rounded to integers after each update
- **Order on equal ratings**: after a short ranking most songs have been compared once and sit on 1524 (won) or 1476 (lost), so ties decide most of the Top 10 and the tier list. `EloRating.rankingOrder` puts the one that faced the stronger opponents first (average of its opponents' current ratings, like a chess tournament tie-break), and `KanyeUtils.songOrder` then falls back to Spotify streams. Every song list sorts with `songOrder` (results, `getTopSongs`, `getTopAlbums`, tier list, the taste card's bottom picks) so they never disagree; album mode uses `AlbumRankerCore.ranked()`. Do not sort songs by rating alone
- Phase-based dynamic pairing (popular songs first, finals mode at 80+ comparisons), winner carry-over, album coverage (every album gets a compared song by comparison 20 and a second by 30), classic-album boost, and cross-tier challenges. Full details in `docs/ALGORITHMS.md`.

### Song Database
- 17 albums, 198 songs (filtered to the most-streamed tracks, so per-album song counts are lower than `trackCount`)
- Albums range from "The College Dropout" (2004) to "Bully" (2026)
- Each song has `spotifyStreams`/`spotifyRank` (drive popularity tiers) and `spotifyUri`
- `songs.json` is fetched with a cache-busting query (`?v=4`); bump it when the data changes

### Core Features
1. **Pairwise song comparison**: tap/click a card, or keyboard (Left/1, Right/2, Space/S to skip)
2. **"Watch" clips**: YouTube embed in a modal for songs listed in `data/video-links.json`. An entry is either a video ID string or `{ "id": ..., "label": ... }`; the optional label is shown as a caption on the card (e.g. "MBDTF short film"). The modal is capped by the window's height as well as its width so the close button is always on screen; the close button, the dark backdrop and Esc all close it
3. **Mid-session song requests**: search and queue up to 5 songs; each appears 4 times, spaced out, against similarly rated opponents. Queue logic in `js/song-request.js`, UI in `js/song-request-ui.js` (drawer on desktop, full-screen sheet at 540px and below)
4. **Progress tracking and early exit**: milestone progress bar; "I'm Done" unlocks at 20 comparisons; "Continue Ranking" returns to comparisons from results. **Once unlocked, three things point to results and none stops the ranking** (`UI.PROGRESS_MODES`, `updateShowResultsButton`): the button turns gold and reads "See my Top 10" ("See my album ranking" in album mode) because "I'm Done" made results sound like quitting; the progress message ends in a link, "See it, then keep ranking", because on a laptop the button is below the fold; and one notification, "Your Top 10 is ready · Tap to see it", shows for 7 seconds at the unlock only (top of the screen on desktop, bottom on phones so it does not cover the first song's title; it ignores taps for its first 700ms so a tap meant for a card cannot land on it). The link and the notification track `results_nudge_clicked` (label `progress_link` or `unlock_toast`)
5. **Results**: Top 10 songs and top 5 albums (album formula in `docs/ALGORITHMS.md`), each song with Watch and Spotify links, plus "Copy tracklist"
6. **Insights** (`js/share-incentive-simple.js`): songs get an underrated pick, "Just Missed the Cut" (#11), and era preference; albums get "Your Kanye Timeline" and the album that just missed the top 5
7. **Sharing/export**: Canvas-generated images. "Share my Top 10" (`#share-top-songs`) sticks to the bottom of the screen while the song list is in view, and on phones the taste card's Share button does the same over the card. Both go through `KanyeUtils.shareOrCopyImage`: Web Share on phones, image copied to the clipboard on desktop, download as the fallback. The tier list's Share (`#tier-share-image`, "Share my tier list") floats the same way over the board, in the light pill in both themes because the board is always dark, and the move bar opens over it; it still downloads on desktop. The bar tracks `share_clicked` with platform `top_10_bar`
8. **Back button**: undo last comparison, rolling back ratings and all pairing state, in-memory history cleared on start/restart (on mobile, 768px and below, it only appears once 2 comparisons are done)
9. **Globe stage** (`js/globe-stage.js`): the landing hero is a dark stage band (dark in both themes) where START stands on a spinning dome, after the 2026 Ye Live tour stage. START stays alone and centered up there, as if Ye were standing on the Earth: do not put other buttons beside it (tried and undone 2026-12-26). The dome is Canvas 2D sphere-mapped from `assets/stage/` textures and cycles Earth, album-color washes and the Moon (`TIMELINE`/`WASHES` in `GlobeStageCore`, wash ids match `album-colors.js`). Tapping it slows the spin and fires `globe_tapped`. It only animates while the landing screen is visible, shows a still frame under reduced motion, and lowers its render resolution on slow devices. `window.globeStage` exposes `isReady/isRunning/currentScene/domeTop` for E2E tests
10. **Tier list** (`js/tier-list*.js`): "Reveal your tier list" near the top of results opens its own screen with Songs / Albums tabs. `TierListCore` buckets ranked items by rank percentile alone (S 10%, A 20%, B 30%, C 25%, D 15%; #1 is always S), so every tier fills whatever the scores are; items on the same score rank in the order `getTierListItems` gives them (see "Order on equal ratings"). Ties used to share a tier, which after 22 picks put 15 songs in S and 20 in B with none in A or C. Songs = only compared songs; albums = all 17, with albums under the 2-compared-song minimum in an Unranked tray. Tiles fill in D up to S with a pause before S (skipped under reduced motion). Tap a tile, then a tier in the bottom move bar (or a tier label) to move it; moves are pinned, survive Continue Ranking, and clear on restart. Shares a 1080x1920 PNG per tab and a silent reveal video (canvas `captureStream` + MediaRecorder, MP4 where supported, else WebM); the on-screen reveal and the video share `TierListExport.revealSchedule`. `window.tierListUI` exposes `kind/board/isRevealing()` for E2E tests
11. **Album mode** (`js/album-ranker.js`, "ALBUM MODE" section of `js/app.js`): "Rank albums instead" at the bottom right of the landing globe stage (below the stage at 900px and under, where it used to cover the line a globe tap shows), START on the `/albums` page, or the `/?mode=albums` link, compares the 17 albums head to head instead of songs. `body.album-mode` hides song-only controls (Watch, song requests); cards show cover, name (`UI.ALBUM_SHORT_NAMES`, e.g. MBDTF), artist, year and the top 3 songs plus "+N more". `AlbumRankerCore` pairs unseen albums first (all 17 within 9 picks), then the least-compared album against a close-rated album it hasn't faced, never rematches, and keeps its own `EloRating`. I'm Done at 15 picks (`KanyeUtils.ALBUM_TIER_UNLOCK_AT`; milestones 15/30/50 via `UI.PROGRESS_MODES`) opens `#album-results-screen`: all 17 ranked, Reveal your tier list (albums only, own pins in `app.albumTierList`), Keep ranking albums, Start Over. **Song and album sessions coexist**: `app.mode` is the active one, `setMode()` parks the other mode's pick counter and undo history in `app.modeState`, and the Songs / Albums switch on both results pages (`.mode-tab`, `openSongMode`/`openAlbumMode`) shows results when unlocked or resumes/starts that ranking. Only Start Over clears both. Covers are preloaded when album mode starts
12. **Taste card** (`js/taste-card*.js`, `api/`): on song results, "Roast me" / "Gas me up" asks `/api/taste` what Ye would say about the list. The card shows an archetype title, 2 to 3 lines in his voice labelled "AI parody of Ye. Not a real quote.", one real quote from `js/kanye-quotes.js`, and era DNA bars computed in the browser (`TasteCore.eraBreakdown`). The browser sends only the tone and song ids (`TasteCore.buildRequest`: top 10, #11, three lowest compared); `api/_lib/taste.js` validates them against `songs.json` and builds the whole prompt, so no user text reaches the model. The humour comes from `api/_lib/ye-references.js`: short lyrics keyed by song title, skit descriptions, sayings, and facts about Donda 2, Vultures 1 and 2 and Bully written in our own words (no lyrics on file for those), offered per request for the songs and albums on that list; the model may only twist those (one short line each, never a verse). Guardrails in the prompt: music and taste only, nothing about his politics, religion, health, family, controversies or other living people. Each request gets a random opening angle and 6 random real quotes so regenerated cards differ. **The card must not misstate the list**: the prompt gives exact counts (`listFacts`: songs per album and per era as "N of M", hits, deep cuts) and every opening angle states its own count, because "how much of the list is Graduation" once got "half your list" back for 2 songs of 10. Bottom picks are labelled Last / Second to last / Third to last, because real cards called the second-lowest song "dead last". `api/_lib/card-check.js` then reads each line for shares (half, most, whole list, percentages), song counts beside an album or era, ranks, which song is called last and how many albums are missing, and a line that does not match is left off the card and logged by the function (`taste card line dropped`). It judges a number only right beside the album or song it is about and passes everything else: a first version that judged whole sentences dropped 16 true lines in 48 real cards ("second to last", a chart "#1"), and those lines are now tests in `tests/unit/taste-check.test.js`. If Claude declines or returns something unusable the canned `fallbackCard` is shown. Cards are cached per ranking and tone, with 3 regenerations each; Share makes a 1080x1920 image. `window.tasteCardUI` exposes `state/tone/card` for E2E tests
13. **Dark mode, feedback form, rotating Kanye quotes**

### Spotify (no API login)
Each Top 10 row has a "Spotify" link (`open.spotify.com/track/<id>` from `spotifyUri`, opens the app on mobile), and "Copy tracklist" copies `Kanye West - Title` lines (real, uncensored titles) for import tools like TuneMyMusic. A real "Create playlist" button was built and deleted (2026-11-06): Spotify's 2026 Development Mode rules allow one Client ID per developer and 5 users per app, and public access needs a business with 250k MAU. The OAuth version is in git history before that date.

## Development Notes

- **Run locally**: `python3 serve.py` (port 8000). Opening `index.html` directly will fail to fetch the JSON data. `serve.py` has no `/api`, so the taste card shows its error state there; `node scripts/dev-server.js` (port 8010) serves the site plus the real endpoint, reading `ANTHROPIC_API_KEY` from `.env.local` (gitignored)
- **SEO copy is static**: the landing About and FAQ rows, the JSON-LD (WebApplication + FAQPage), the meta description and `llms.txt` repeat song/album counts from `songs.json`, and `llms.txt` has the album list. `tests/unit/seo.test.js` fails when they drift, so update them when the catalog changes. The title and description are repeated in the `og:` and `twitter:` tags (the test keeps them identical and within 60 / 160 characters), and each FAQ item lives twice: visible in `.about-faq` and in the FAQPage JSON-LD
- **`/albums`** (`albums/index.html`) is a second static page, made for "kanye album ranker", the site's top Google search. It holds the text search engines read (17 albums with their three most-streamed songs, how it works); the ranking itself still runs in `index.html`, and START there reports `album_mode_started` with the label `albums_page`. Paths in it are root-relative. `tests/unit/seo.test.js` checks it against `songs.json`
- **Search wording comes from real queries**: exports from Search Console and Bing Webmaster live in `analytics-reports/search/` (gitignored). As of 2026-11-25 the page shows up for song/album "ranker", "tier list" and "niche Kanye songs" searches, which is why the title, About intro and FAQ use those words. `meta keywords` was removed (search engines ignore it); Ye/Yeezy are tied to Kanye West through `sameAs` links in the JSON-LD
- **Site icons** are the goat's head cropped from `assets/goat.jpeg` by `scripts/make-icons.py` (`goat_circle.png`, `goat_touch.png`, `favicon.ico`). Keep `sizes` on the two `<link>` tags and keep the icon URLs stable: Google showed the old one (no `sizes`, empty `favicon.ico`) at 18px inside a 28px white circle, and re-reads icons only every few days to weeks
- **Mobile-First**: Touch-friendly interface with large tap targets (44px minimum, enforced in E2E tests)
- **Performance**: next comparison's album art is preloaded; YouTube iframes are only created when "Watch" is clicked; globe stage textures load after `window.load`
- **Storage**: no ranking progress is persisted; every session starts fresh. localStorage holds the theme, back-button history, song request queue, share-incentive state, and the internal-user analytics flag
- **Secrets**: only public identifiers (EmailJS public key) live in client code. The one secret is `ANTHROPIC_API_KEY`, set in Vercel (Production and Preview) and in `.env.local`; it comes from a dedicated `kanye-ranker` workspace in the Claude Console with a monthly spend limit
- **Taste card cost and abuse limits**: about $0.008 per card on Sonnet 5.5 at low effort (Haiku 5.5 was tried first: weaker jokes and about 7s per card against 2.5s). `/api/taste` only accepts browser calls from kanyeranker.com, localhost and the deployment's own Vercel URLs, but scripts can fake that, so the real limits are the Vercel Firewall rate limit rule on `/api/taste` (returns 429, which the card handles) and the workspace spend cap
- **Analytics**: Google Analytics 4 (G-Z2S91E0R6Z) and Microsoft Clarity (spowj2ipam)

## Testing

- `npm install` once, then:
  - `npm test` (or `npm run test:unit`): Jest unit tests in `tests/unit`. No test calls the Claude API: unit tests inject a fake client, E2E mocks `/api/taste` with `page.route`
  - `npm run test:e2e`: Playwright E2E in `tests/e2e`, across Desktop Chrome/Firefox/Safari, Mobile Safari (iPhone 13), Android Chrome (Pixel 7), and iPad; auto-starts `http-server` on port 8080
  - `npm run test:all`: both
- Details and manual release checklist: `docs/TESTING.md`

## Deployment

- **Hosted on Vercel**, not GitHub Pages: DNS for kanyeranker.com points at Vercel, and Vercel builds production from the `live` branch, which a release moves up to `main` (see Shipping)
- **Gated on CI**: `.github/workflows/ci.yml` runs Jest plus Playwright (Desktop Chrome, Mobile Safari) on every push to `main` and every PR. A Vercel Deployment Check requires the `test` job to pass before a build is promoted to the custom domain, so a red build never goes live. A release keeps the commit from `main`, so the check that ran there is the one Vercel reads
- **The function deploys with the site**: Vercel installs `dependencies` from `package.json` and builds `api/taste.js` on every deploy; it needs `ANTHROPIC_API_KEY` in the Vercel project (Production and Preview). The rate limit on `/api/taste` is a Vercel Firewall rule set in the dashboard, not code
- **Don't rename the `test` job** without updating the Deployment Check in Vercel (Project Settings > Build and Deployment > Deployment Checks); Vercel matches checks by job name and would hold every deploy
- Emergency bypass: **Force Promote** on the Vercel deployment page
- `.github/workflows/indexnow.yml` runs when a release changes `index.html` or `albums/index.html` (`release.yml` starts it, or a push to `live` from `npm run release`): it waits until the live pages match the released files (so only after Vercel promotes the build), then pings IndexNow so Bing recrawls both pages. It is not a deployment check. Google does not use IndexNow; request indexing in Search Console after copy changes
- `.github/workflows/clip-check.yml` runs `scripts/check-video-links.js` weekly to catch dead Watch videos; it is not a deployment check
- GitHub Pages was turned off 2026-10-30 (it was a redundant build nothing pointed at)

## Recent Updates

- Album ranking page (2026-12-31): `/albums` gives album ranking its own title, address and text. "kanye album ranker" was the top Google search in Search Console (8 of 30 clicks in 3 months) but pointed at a homepage about songs. Linked from About on the homepage, the sitemap and `llms.txt`
- Clearer goat icon (2026-12-31): Google drew the favicon small inside a white circle. The icon is now the goat's head instead of the whole animal, declares its size, has a square version for iOS, and `favicon.ico` is a real file (it was empty)
- Results nudge and tier list share (2026-12-30): Clarity recordings of the 12 visits with picks (Dec 15 to 28) showed 4 of 10 visitors who passed the unlock never opening results, and 3 who rearranged a tier list by hand leaving without a share, because Share sat below the fold. At the unlock the button turns gold and reads "See my Top 10", the progress message links to results, and one notification says they are ready; Share on the tier list floats at the bottom of the screen like the Top 10 bar. `results_nudge_clicked` says which nudge was used
- Quieter homepage (2026-12-31): the "Which song defines your Ye era?" box and the album list are gone, and About and FAQ are `<details>` rows that start closed. Their text stays in `index.html`, never injected by script, because it is nearly all the readable text search engines have. On phones "Rank albums instead" sits below the globe stage
- Watch video fits short windows (2026-12-30): the 16:9 clip was sized from the window's width alone, so on a short laptop window (1366x650 and smaller) the header and its close button sat above the top of the screen and Esc did nothing. A Clarity recording showed a visitor reopening the site in a new tab to get out. The clip is now capped by the window's height and Esc closes it
- Even tier lists after short rankings (2026-12-27): tiers are split by rank alone instead of letting tied songs share a tier, and tied ratings are ordered by strength of opponents, then streams, in every song list. A 22-pick ranking went from 15 / 0 / 20 / 0 / 2 songs in S to D to 4 / 7 / 11 / 9 / 6
- Taste card facts (2026-12-27): the prompt gives exact counts and a server-side check drops a line whose share, count or rank does not match the list, after a roast called 2 songs of 10 "half your list". 48 real cards from the old prompt had 7 with a wrong fact, mostly the wrong song called last; 48 from the new prompt had none
- Batched deploys (2026-12-25): production builds from `live`, released twice a day instead of on every merge; previews off, with a build check on each PR instead. The release job confirms each release against `/version` (2026-12-26)
- Taste card (2026-11-26): "Roast me" / "Gas me up" on song results, written by Claude Sonnet 5.5 in Ye's voice from his own lyrics, skits and tweets, with a real quote, era DNA bars and a share image. First server-side code in the project (`api/taste.js`)
- Album mode (2026-11-25): rank the 17 albums head to head from the landing page or `/?mode=albums`; album results and tier list after 15 picks; song and album rankings coexist behind a Songs / Albums switch on the results pages. Built for the "kanye album ranker" and "kanye tier list" searches. Vultures 1 cover shrunk from a 3.9MB PNG to a 120KB JPG
- Search copy tuned from Search Console and Bing data (2026-11-25): title and FAQ now cover album ranking, tier lists, niche songs and "Ye"; Kanye West entity links in the JSON-LD; IndexNow ping on deploy
- Album coverage in early pairings: every album gets a compared song by comparison 20 and a second by 30, so all 17 albums can be ranked; replaced the album diversity roll and the Bully new-album boost (2026-11-13)
- Tier list: S-D song and album tiers from your ranking, D-to-S reveal, tap-to-move edits, share image and downloadable reveal video
- Spotify links on each Top 10 song and "Copy tracklist" for playlist import tools; the disabled Spotify OAuth playlist export was deleted
- CI with deploys gated on tests (Vercel Deployment Checks); undo rewritten to restore exact state; ~640 lines of dead pairing code removed; 26 broken Watch videos replaced; analytics tracking fixed
- Mid-session song requests with queue management, plus cross-browser E2E coverage
- Added Bully (2026) with a new-album boost in early pairings; switched to the deluxe cover and added "OK"; removed the landing page Bully banner and featured-artist tags from titles
- Renamed "Listen" to "Watch" and added curated clip labels; removed the lyrics button
- Added Jest unit and Playwright E2E suites
- Built Spotify playlist export, then disabled it pending API access
- YouTube link fixes and additions; larger preview modal on desktop
- Consolidated duplicate CSS/JS and merged the quote system into one rotating section
- SEO improvements, album collage social preview image, circular goat favicon

## Docs

Local docs live in `docs/` (gitignored):
- `docs/ROADMAP.md`: Now/Next/Later plan
- `docs/ALGORITHMS.md`: pairing, ELO, and album ranking algorithms in detail
- `docs/TESTING.md`: how to run the suites, what they cover, release checklists
- `docs/ANALYTICS.md`: every GA4 event and param, plus the custom dimensions that still need registering
- `docs/clip-descriptors.md`: every Watch video with its label, status and YouTube title (broken ones flagged)
- `docs/archive/`: superseded docs and 2025 analytics reports

## Analytics & Reporting

### Analytics Configuration
- **Google Analytics 4**: Property ID 498617351 (accessed via `analytics-mcp` MCP server)
- **Microsoft Clarity**: Project ID spowj2ipam (dashboard only; the `clarity-kanye` MCP server was removed in December 2026)
- **MCP Configuration**: `analytics-mcp` is defined in `.mcp.json`, which points at a local Google credentials file
- **Reports**: Generated in `analytics-reports/` (gitignored). 2025 reports are archived in `docs/archive/analytics-reports-2025/`.

### Running Analytics Reports
Use the `/analytics-report` command (`.claude/commands/analytics-report.md`) to generate GA4 reports:
- Daily: `/analytics-report` or `/analytics-report daily`
- Weekly: `/analytics-report weekly`
- Biweekly: `/analytics-report biweekly`
- Monthly: `/analytics-report monthly`

Reports use GA4 only. The MCP server handles authentication automatically using the configured credentials.
