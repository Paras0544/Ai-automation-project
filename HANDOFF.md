# Well Priced — handoff for a new Claude chat

Read this first, then README.md, data/principles.md and data/learning/notes.md. State as of **1 Dec 2026**.

## What this is
@wellpriced.fit: a fully automated Indian budget menswear affiliate reel page. Owner: Paras. Goal: hands-off, self-improving passive income. He expects Claude to anticipate edge cases, run its own learning loops (trends, presentation, what earns) and learn from top pages without being told.

- Repo: github.com/Paras0544/Ai-automation-project · site: wellpriced.pages.dev (Cloudflare Pages, `_redirects` short links `/go/<slug>-<hash>`)
- Stack: Node ESM + Remotion 4 (ProductReel, DropReel, ToolsReel) + GitHub Actions + Gemini free tier (planning, vision, TTS) + rembg cut-outs.
- Products: Bear House via Cuelinks (11.25%, 7-day cookie). Cuelinks deep links are broken; a support email has been sent.
- Learning: Thompson-sampling bandit over formats (finds, guess, pricedrop, steal, drop), hook styles, hashtags, voiceover, price shown vs DM-only, music. Style guide in data/style.json ("in"/"out" by category; no skinny jeans etc.).
- Voice: Hindi/Hinglish voiceover (Gemini TTS, voice Puck, one call per reel). Drop-poster format with cut-outs, cream background, terracotta Anton titles.
- DM bot: comment LINK → DM with a short link (dm.yml every 10 min). Verified working.

## Schedules
- GitHub Actions: daily.yml (2 reels/day), post.yml, dm.yml, research.yml (Wed + Sat: the Instagram route, then the cloud web fallback), tools-preview.yml.
- Claude scheduled tasks:
  - Daily check `trig_01KvQLssqMwYvKiCfPPQbsqC`, 10:43 IST. Also re-dispatches when the GitHub cron skips.
  - Weekly review `trig_01Fjc7VQh9AvRq4jBsWgiirV`, Sun 16:57. Also runs the README "standing extra steps".
  - Guides `trig_0169G4ptm64ZwciJuXUnwNrc`.
  - Trend scout `trig_01NWgXMGeomAVvfb2waxamFX`, Wed + Sat 20:41 IST. Needs the laptop.
- Dispatch workflows with `gh api -X POST repos/Paras0544/Ai-automation-project/actions/workflows/<file>/dispatches -f ref=main` (`gh workflow run` fails in the sandbox).

## Research loop
- scripts/research.mjs: Business Discovery on data/research/watchlist.json, finds outliers, Gemini vision analysis, writes insights.json (read by strategy typeBoost and the planner prompt).
- scripts/research-web.mjs (cloud fallback): Gemini + Google Search. The **free tier has no search**, so it writes data/research/needs-web-research.json, and the Sunday review must then do the research with its own web search and update insights.json. Billing in AI Studio with a spend cap would let it run alone (about 8 searches/week).
- Key finding: Myntra's native affiliate product tags in Instagram Reels went live in India in Oct 2026. Paras's Glam Clan application is **under review**. Once approved, tag Myntra products in reels (manual in the app).

## Blocker: Instagram stats (insights + Business Discovery)
- Error: "(#10) Application does not have permission". The app (1197609799595445) is in portfolio 1450796073345864; the Instagram account is in the Instagram-only portfolio 2153849711936807, which has no ad account and can't add partners or Pages.
- Created 1 Dec: FB Page **Well Priced** (id 61597151158162) under the FB profile "Dec Rice". It's in the same Accounts Centre as @wellpriced.fit.
- **Instagram put @wellpriced.fit on a temporary action restriction** ("to protect your profile"). Don't retry before **3 Dec**; one attempt only.
- Next: Instagram app → Edit profile → Page → Connect existing → Well Priced. Then make a Facebook-login token on app 1197… with:
  - instagram_basic
  - instagram_manage_insights
  - pages_show_list
  - pages_read_engagement
  - business_management

  Paras pastes it into the IG_ACCESS_TOKEN secret; then dispatch ig-check, metrics and research.yml. If it's still restricted, wait 3 more days.

## Pending / next
- Build the "versus" format and a carousel format (reuses cut-outs).
- Retry rejected cut-outs with the product's other images.
- Bit tools page: Instagram account around 12 Dec.
- Bio and highlights.
- Follow-ups: vCommission, Myntra Glam Clan, Cuelinks.

## Rules Paras set (always)
- Never show tokens or secrets in chat. Paras adds GitHub secrets himself.
- Paras handles passwords, OTPs, logins, popups and 2FA.
- No card, PAN or bank details.
- Creating accounts and accepting terms need his explicit yes.
- Don't submit App Review. Don't log out.
- Instagram browsing stays read-only.
- Stay out of personal Telegram chats and the Notion Finances passwords.
- He wants direct, opinionated answers and self-sufficiency, not questions he'd expect Claude to answer itself.
