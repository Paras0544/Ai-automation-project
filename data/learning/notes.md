# Notes for the Sunday weekly review

Daily checks leave observations here; the weekly review acts on them and clears what's done.

## Scheduler reliability (GitHub free cron)
- 2026-11-29: "Daily reels" (cron 03:47 UTC) had no scheduled run yet today by 10:43 IST; today's two runs were manual dispatches (04:36, 04:52 UTC). The 28 Nov runs were all dispatches too: the schedule has never fired on its own so far.
- 2026-11-29: "Extra posts" 13:47 UTC slot started 21:25 UTC (7.6 h late). 08:47 UTC slot: no run seen.
- 2026-11-29: "Comment to DM" (every 10 min) ran on schedule only twice in ~14 h (22:09, 03:00 UTC). The "DM within ~10 min" principle is not being met.
- 2026-11-29 (later, approved by Paras): built our own scheduler instead of an external one: the Comment-to-DM job now loops ~5.5 h (DMs every 3 min), starts Daily reels / Extra posts when due (scripts/tick.sh) and re-dispatches itself; hourly cron only revives the chain. ig-post.mjs got a ramp guard (posts per IST day + 3 h gap) so double triggers can't over-post. Weekly review: check the chain stayed alive all week and whether the daily.yml cron is still needed.
- 2026-11-30: Daily reels started 03:48 UTC (09:18 IST) by our own chain dispatch, posted 03:52 UTC; no backstop needed. Extra posts ran 17:11 and 21:28 UTC on 29 Nov (schedule events, hours off their slots, harmless before the 5 Dec ramp). Comment-to-DM chain re-dispatched itself at 22:31 and 04:03 UTC: alive.
- Earlier verdict: an external scheduler is needed (e.g. a free Cloudflare Worker cron or cron-job.org calling the workflow dispatch API). Needs a fine-grained GitHub token with Actions: write; the same token (+ Secrets: write) would also set GH_SECRETS_TOKEN so the Instagram token renews itself (HAS_PAT=false in runs today).

## Metrics
- 2026-11-29: Instagram insights return "(#10) Application does not have permission for this action" — metrics.json only gets likes, no reach/watch time/shares, so the learning loop can't rank by what Instagram ranks. Token needs the insights permission (instagram_business_manage_insights); Paras asked to regenerate.

## Catalogue
- 2026-11-29: Bear House sweater, loafer, co-ord give 0 usable products under ₹2,499 with 4+ sizes, though the collections aren't empty (probe: sweaters feed 324 KB, loafers 70 KB). Likely all over the cap or low on sizes. Knits/loafers are on-trend in winter: decide whether a higher cap for these types fits the "well priced" promise. jacket/hoodie/jeans have only 5 each, shacket 3.
- 2026-11-29: QC failed "Guess the price: oxford shirts" for being all basics / slim-looking. style.json "in.top" counts plain "solid"/"striped" as on-trend, so a reel of plain shirts scores as all-in. Consider dropping those two from in.top.

## Gemini
- 2026-11-29: Repeated manual dispatches burned the free daily quota of most flash models; QC fell back down the chain to gemini-3-flash-preview. Fine at 1–2 runs/day; watch once 3 reels/day starts.

## 2026-11-29 Instagram insights still blocked
- Re-tried: token from app 1197609799595445 (insights permission is already "Ready for testing") → login dialog forces picking business "Well Priced | Men's Outfits" (2153849711936807), which is disabled because Paras's Facebook account isn't in it.
- Partner share 2153 → 1450796073345864 again refused ("Unable to add a partner, try again later").
- New app "Well Priced Insights" (1537987511554847) created: Unified login requires a business portfolio too, so it doesn't help. Unused; delete only if Paras asks.
- Weekly review: retry the partner share each Sunday; once it works, regenerate the token (Generate token → pick @wellpriced.fit with insights) and Paras updates IG_ACCESS_TOKEN.

## 2026-11-29 weekly review (first one)
- Done: style.json refresh (plain solid/striped no longer counts as on-trend; slim-fit shirts demoted to basics; added turtleneck, ribbed, herringbone, pleat, chelsea, quilted, wool…); rules.md occasion rule replaced (it caused "office trousers"/"date night layers").
- Done: sweaters + loafers get a ₹2,999 cap (sources.json maxPriceByType, strategy caps).
- Found: Bear House prices rose after Black Friday on items in posted reels (spot-check 29 Nov: chili-bk ₹1,299→₹2,599, southe ₹999→₹1,767, kugro-ol ₹999→₹1,899). Catalog kept the old price when an item rose above the cap. Fixed: import now marks those items off; site/feed hide stale looks; DMs quote live prices; scripts/price-watch.mjs logs posted reels whose prices changed (data/learning/price-watch.json). Public correction comments are off unless Paras sets repo variable PRICE_WATCH_COMMENT=1.
- Voiceover built (scripts/lib/voiceover.mjs). Stays weight 0 until a real cloud preview (Preview reels, voiceover=on) shows clips; next review: if the preview look JSON has a "vo" array, set experiments.voiceover.on to 0.5.
- Next review: check the scheduler chain stayed alive all week; whether daily.yml cron ever fired on its own; retry the Meta partner share.

## 2026-11-30 daily check
- Fixed: "Steal the look" never considered catalog "outerwear" (jackets, sweaters, hoodies, sweatshirts: 73 items), so "winter layers" could only pick shirts; today's reel was a checked shirt + trousers + sneakers under a "winter fit" hook (QC flagged it). Outerwear now counts as the top piece and the top shortlist alternates product types.
- Budget squeeze for steal: the cheapest sneakers are ₹2,099+, leaving ≤ ₹1,601 for the top under the ₹4,999 cap, so sweaters/most jackets can't fit a winter look. Weekly review: consider a ₹5,499 cap for "winter layers" only, or cheaper footwear (no Bear House shoes under ₹2,099 in stock now).
- Catalogue for the 5 Dec ramp (2/day): deep types are flannel, trouser, sweater (40 each), sneaker 12, cargo 11, sweatshirt 7; thin: shacket 2, loafer 4, hoodie 4, jacket/jeans 5, co-ord 0. The planner already skips types below the minimum, so the ramp is covered for the next 7 days, but finds reels will keep landing on the same few deep types.
- The 29 Nov price-watch "changes" (polos/trousers up after Black Friday) are back to the reel prices in today's live feed; price-watch overwrote them with []. Fine (prices recovered), but the log doesn't keep history: weekly review could append instead of overwrite.

## 2026-12-01 daily check
- Scheduler: Daily reels started 03:47 UTC (09:17 IST) by our chain dispatch, posted steal-the-look-old-money 03:53 UTC (QC 9/10) + Telegram; no backstop needed. Extra posts fired by schedule 04:16 UTC (on time-ish, idle before the 5 Dec ramp). Comment-to-DM chain alive (dispatch 02:09 UTC, running).
- Spot-check (catalog refreshed live 03:47 UTC, price-watch 03:53 UTC no changes): rail-ow polo ₹999, zimb-ny trousers ₹1,299, vinson sneakers ₹2,279, photos match names. QC note: the sneaker photo shows acid-wash jeans, off-theme for "old money". Weekly review: for footwear in steal looks consider a shoe-only image (later image in the product gallery) when one exists.
- Done: price-watch keeps a capped history per reel (rises and recoveries), so the weekly review sees swings even after prices go back.
- Still open: insights permission (#10) — metrics are likes only. No new emails from Cuelinks/vCommission/Myntra.

## 2026-12-01 Drop poster format (from @linen_alchemy study)
- Live from today: format "drop" (weight 1.3), prices-in-DM experiment (experiments.price), identity hooks, ramp capped at 2/day.
- Known gap: when a cut-out is rejected (broken pose), that piece shows its original photo, which can look out of place (dark studio shot among cream cut-outs). Next improvement: try the product's other Shopify images (/products/<handle>.js images[1..]) until one cuts out cleanly.
- Watch in metrics: drop vs finds/guess, and price "dm-only" vs "shown" on comments, sends and DM clicks. Don't conclude before ~5 reels each.

## 2026-12-01 Trend scout (manual, browser) — for the Sunday review
- BUILD NEXT: "versus" format (two outfits side by side, "His Move / Counter", "Her Ex vs You"): @budgetfitzz gets 1.8M-2.3M views on these vs 106-223K on poster reels. Spec in data/research/insights.json formatIdeas[0]. Use cut-outs (scripts/cutout.py), both looks from the steal candidates, end on "which one? comment 1 or 2" + LINK CTA.
- Banter hook style added (weight 1.5). Watch it.
- Business Discovery API is blocked by the same Meta permission issue as insights; research runs via the browser scout until then.

## 2026-12-01 — Web research: automated / faceless fashion pages (by Claude, cloud fallback built)
- Cloud fallback now live: `scripts/research-web.mjs` runs in research.yml (Wed + Sat) whenever the Instagram route gives nothing fresh. Gemini + Google Search; if search isn't on the key's tier it writes `data/research/needs-web-research.json` and the Sunday cloud review does it with web search.
- Biggest finding: Myntra's native Instagram affiliate product tags went live in India in Oct 2026 (1M+ sign-ups; 3x payouts during Big Fashion Festival). Glam Clan approval is the unlock: then tag products directly in reels.
- Affiliate-tagged reels go into Meta's Partnership Ads hub, so brands can boost them under our handle.
- Faceless pages that work: fixed formats, 1-2 reels/day, weekly iteration, carousels for saves, money tied to transactions (affiliate) instead of shoutouts. Wishlink Engage (comment-to-DM) is the market standard: we already run our own.
- Watchlist + @kinshukwearss (Wishlink menswear lookbook page).
- Meta insights: Planoly's docs confirm analytics need the Instagram account linked to a **Facebook Page** (Instagram API with Facebook Login). Partner share into the app's portfolio failed a 3rd time ("try again later"), so the Page route is the real unblock.

## 2026-12-01 13:22 — Meta: real blocker found
- Instagram itself put @wellpriced.fit on a temporary action restriction ("You're temporarily restricted from taking this action to protect your profile"). This is the same cause behind every "Unable to add a partner – try again later" today.
- The portfolio 2153849711936807 is Instagram-only (made via Instagram login), so it has no ad account and can't add partners or Pages. Not a ban.
- Done: Facebook Page "Well Priced" (id 61597151158162, Apparel & clothing, site wellpriced.pages.dev) created under Dec Rice; Dec Rice + wellpriced.fit + the Page are in one Accounts Centre.
- Left: Instagram → Edit profile → Page → Connect existing → Well Priced. Retry ONCE on 3 Dec (scheduled follow-up), not before; each retry can extend the restriction. Then use the Facebook-login token route on app 1197609799595445.
- Until then the stats come from the cloud web fallback + Sunday review; posting and the DM bot are unaffected.

## 2026-12-02 daily check
- Scheduler: today's Daily reels was started 03:47 UTC by our chain dispatch (on time). GitHub's own 03:47 UTC cron for 1 Dec fired at 21:59 UTC, ~18 h late, and posted sweaters-under-2-999 at 03:40 IST (dead hour). Extra posts: the 1 Dec 13:47 UTC slot never fired (last scheduled runs 30 Nov 21:41 and 1 Dec 04:16 UTC, both 8-14 h late). Idle before the 5 Dec ramp, but from 5 Dec the 19:17 slot can't rely on GitHub cron: weekly review should confirm tick.sh / the DM chain dispatches post.yml.
- Fixed: posts are held during quiet hours 00:00-08:00 IST (ig-post.mjs); a late cron now renders but leaves the reel for the next run.
- BIG: The Bear House ended its Black Friday sale overnight (tees 999→1,049-1,199, flannels 899→1,329+, polos 999→1,359+, cargos 1,299→1,689, sneakers 2,279→2,799). With the old caps only sweaters had products, so both 2 Dec planning runs could only pick "Price drops", and that failed: 3 candidates (all slim-fit formal trousers, which are "out") vs a Gemini schema demanding 4 picks → it repeated a product 3x and the reel was skipped. No reel was made on 2 Dec; the queue is empty.
- Fixed: price-drop candidates get the same style/size filter as finds; schema minItems 3 (format minimums are enforced in validate); a repeated pick is dropped instead of failing; strategy only offers price drops with 4+ distinct items.
- Caps raised to the store's post-sale level (strategy.json _capsWhy): tee 1,499, shirts/polos/cargo/trouser/jeans 1,999, sweatshirt 2,499; steal cap 5,499 and steal footwear up to ₹2,999 (sneaker import cap 2,999). Next types available: tee 9, flannel 11, polo 6, sweatshirt 6, sweater 25 + steal (clean casual / winter layers / streetwear / date night). Enough for 2/day with the 3-day no-repeat.
- Weekly review: (1) these caps weaken "well priced"; lower them the moment a sale returns, and treat a second paying store (vCommission/Snitch, Myntra) as the priority — one store's pricing decides whether we can post at all. (2) old money / office smart steal looks are too thin now.
- Spot-check: adad-ol (Olive fuzzy knit polo sweater) live ₹2,799, 5/6 sizes, matches the reel. Live tee asiat-tl now ₹1,049 (MRP 1,499): prices are still moving daily.

## 2026-12-02 Trend scout (browser + web)
- STOPPED EARLY: after the @budgetfitzz grid (fine), opening one reel page sent the built-in browser to Instagram's "Try another device to continue" account-recovery screen. Nothing clicked; Paras notified. Don't browse Instagram again until he confirms the account is OK; with the existing action restriction, the scout should stay on grids only (no reel pages) and max ~5 pages when it resumes.
- @budgetfitzz (550K): new "Her Ex vs You" versus reel at 2.4M (plus 154K), "Parachute" single-item split poster 1.2M; posters 60-235K. Versus is still the clearest winner we don't do.
- BUILT: format "versus" (src/VersusReel.tsx, finds.mjs FORMATS/FORMAT_BRIEF/validate + budget repair, strategy.mjs planner, strategy.json weight 1.2, cap ₹5,499 per fit, aesthetics clean casual / winter layers / streetwear / date night / old money). Banter hook, sides named from the hook, prices-in-DM experiment applies, no voiceover yet (4 scenes, not one per item). Cut-outs via rembg like drop. Principles updated so QC passes it.
- Watch: versus vs drop on comments ("1"/"2" + LINK), sends, DM clicks. Next idea queued: hero-item split poster (insights.formatIdeas[1]).
- Web trends agree with style.json (relaxed/baggy, parachute, knits, overshirts); no style.json change. Pink accent (single source) not adopted.

## 2026-12-03 daily check
- BIG: Instagram locked @wellpriced.fit at ~15:14 UTC on 2 Dec, the same minute the trend scout hit the "Try another device to continue" screen. Since then the Graph API answers "Object with ID ... does not exist / missing permissions" for the account (17841461989685675) and every posted reel (not a token-expiry 190 error, so the token is fine; the account is behind a security check). Today's reel (steal-the-look-streetwear-under-5-499, QC 9/10) rendered but could not post; Telegram follows Instagram so nothing went out. guess-the-price-sweaters (QC 9/10) also waits in the queue. Comment-to-DM read 0 comments since. Paras notified: he must clear the check in the Instagram app on his phone.
- Done: rampPaused true (stays at 1/day once posting resumes; principles: pause the ramp if flagged). Unpause only after a week of normal posting. dm.mjs now backs off to one probe per 30 min when every reel read fails (instead of every 3 min against a locked account) and records data/learning/dm.json accountBlocked.since; it clears itself when reads work again.
- Scheduler: Daily reels ran on schedule at 03:13 UTC (08:43 IST) — earlier than its 03:47 cron, so this is most likely the 2 Dec slot ~23.5 h late; no backstop needed. Extra posts started 2 Dec 12:00 UTC, before its 13:47 slot, so it was the 1 Dec slot ~22 h late; no 2 Dec slot run yet. GitHub cron is effectively ~a day late: from 5 Dec the 19:17 IST post must come from tick.sh / the DM chain (weekly review: confirm).
- Spot-check not possible from the cloud check (store and WebFetch both blocked this run); the queued look was price-checked at render (cream crew neck ₹1,499, grey waffle cargos ₹1,359, off-white canvas sneakers ₹2,599 = ₹5,457 ≤ ₹5,499) and is re-checked before posting.
- Weekly review: once Instagram is back, run the trend scout without Instagram browsing for at least a week (web sources only); a logged-in browser on the same account as the API is the most likely trigger of both the 1 Dec restriction and the 2 Dec lock.

## 2026-12-04 daily check
- STILL BLOCKED: the Graph API still can't load @wellpriced.fit (both of today's runs: "Object with ID 17841461989685675 does not exist / missing permissions"). Nothing posted since 1 Dec 22:10 UTC; Telegram waits with it. Queue ready to post once it clears: steal-the-look-streetwear-under-5-499 (QC 9; prices match today's 04:58 UTC live catalog: bril-cr ₹1,499, car-sara ₹1,359, beardrift-ow ₹2,599) and guess-the-price-sweaters (QC 9). rampPaused stays true. Paras reminded.
- Scheduler: Daily reels started 03:48 UTC by our chain dispatch (on time); GitHub's own 03:47 cron fired at 04:51 UTC (~1 h late) and planned 2 more reels. Extra posts' 3 Dec 13:47 UTC slot fired at 16:07 UTC (~2.3 h late). No backstop needed today.
- QC failed all 4 reels planned today. Root cause for both versus reels (3 Dec + 4 Dec, 3/10 each, "frame 2 blank"): QC sampled the "first product" frame 0.1 s into the fit scene, before its spring-in animation, so it saw an empty panel; and QC failed dm-only reels for "missing prices" that the experiment hides on purpose (drop flannel reel, 5/10). Fixed: render-all samples versus at 4.6 s / drop at 3.6 s (verified with a still render: frame 93 blank, frame 138 shows all three pieces), and the QC prompt is told about dm-only and the versus format.
- Real issues QC caught (not fixed today): office-smart steal picked a flannel and a loafer gallery image (krolo-gy) that shows mostly trousers; versus bottom cut-outs include the model's shirt torso. Weekly review: (1) add office smart to the "no flannels/cargos/graphics" aesthetic filter like old money; (2) prefer shoe-only gallery images for footwear in every format (versus already does); (3) cut-outs of bottoms should crop to the garment.
- Weekly review: while Instagram is blocked, planning still makes 2 reels per run (4 today across the dispatch + late cron) that can't post and use up the no-repeat window on the thin catalogue. Consider skipping auto.mjs when dm.json accountBlocked is set and 2+ QC-passed reels are already queued.
- Spot-check from this cloud check: store and WebFetch both unavailable again; used the run's live catalogue refresh instead.

## 2026-12-05 daily check
- STILL BLOCKED (day 3): today's Daily reels (dispatched 03:49 UTC by our chain, on time) failed to post which-fit-wins-winter-layers: Graph API still "Object with ID 17841461989685675 does not exist / missing permissions"; metrics reads fail the same way for every posted reel. Nothing posted since 1 Dec 22:10 UTC. rampPaused stays true. Paras reminded.
- QC: yesterday's sampling fix works: versus winter-layers passed 7/10 (was 3/10), drop trousers 8/10. Remaining QC issues are cut-out quality (tops include the model's pants/tee, black matte artifacts) — already queued for the weekly review.
- Scheduler: Extra posts' 4 Dec 13:47 UTC slot fired 21:41 UTC (~8 h late), idle (paused=1). Comment-to-DM chain alive (dispatch 00:06 UTC). No backstop needed.
- Improved: auto.mjs no longer auto-plans while dm.json accountBlocked is set and 2+ QC-passed reels from the last 3 days wait (6 wait now); store feeds/price history still refresh; FORCE_PLAN=1 overrides. Saves the no-repeat window and Gemini quota. When the account comes back, the newest queued reels post first and price re-checks retire any stale ones.
- Spot-check: store fetch unavailable from this cloud check again; queued reels are price-rechecked live before posting.
- Myntra End of Reason Sale starts tonight (email to Paras): irrelevant until Glam Clan approval.

## 2026-12-06 daily check
- STILL BLOCKED (day 4): today's Daily reels (dispatched 03:47 UTC by our chain, on time) failed to post which-fit-wins-winter-layers with the same Graph API "Object with ID 17841461989685675 does not exist / missing permissions"; metrics reads fail the same way. Nothing posted since 1 Dec 22:10 UTC. No Instagram/Meta email in Gmail in the last 4 days. rampPaused stays true. Paras reminded.
- The auto-plan guard worked: no new reels planned today (2 fresh QC-passed reels wait: trousers-every-man-should-have QC 8, which-fit-wins-winter-layers QC 7).
- Scheduler: yesterday's GitHub cron for Daily reels fired 12:39 UTC (~9 h late); Extra posts' 5 Dec 13:47 UTC slot fired 21:33 UTC (~8 h late, would have landed in quiet hours anyway; idle, paused=1). Chain dispatches on time; no backstop needed. Weekly review: GitHub cron is consistently 8-24 h late, so the chain/tick.sh must own every posting slot once the ramp resumes.
- Risk for the weekly review: every locked day eats the Amazon Associates 180-day window (3 sales by ~27 May 2027) and the follower ramp. If the lock isn't cleared by the review, decide whether to put more weight on the website/Telegram funnel (both live, no Instagram needed).
- Spot-check: store unreachable from this cloud check again (curl 000); queued reels are price-rechecked live before posting.

## 2026-12-06 Trend scout (web only)
- Instagram skipped on purpose: @wellpriced.fit is still locked (day 4) and the 2-3 Dec notes say no Instagram browsing until Paras confirms the account is cleared. No grid reads, no watchlist changes, no new pages.
- Web: wedding season runs to 15 Dec (CAIT ~52 lakh weddings), then Malmas. Planner told to use wedding-guest / after-party hooks on smart-casual pieces until 15 Dec, then New Year's Eve / date night + winter layers. Winter sources agree on leather/bomber/flight jackets, chunky and cable knits, relaxed denim, earth tones (olive added to colours).
- Changes: insights sweater 1.25->1.3, polo 1.15->1.1; style.json + "cable". No format built: versus hasn't posted yet, so there are no own numbers to judge it or the queued hero-item poster.
- When the lock clears: give it a week of normal posting before the next Instagram scout, and keep that scout to grids only (max ~5 pages).

## 2026-12-06 weekly review
- Health: every Daily reels / Extra posts run this week finished, but nothing posted since 1 Dec 22:10 UTC. Instagram token check at 11:28 UTC today still gets "Object with ID 17841461989685675 does not exist / missing permissions" (account locked since 2 Dec, day 4). Only Paras can clear it in the Instagram app (log in on his usual phone, follow "Confirm it's you"/"Try another device", no new logins elsewhere). Meta's own forum shows business accounts stuck on "Try another device to continue" for weeks with no fix from the forum; Instagram in-app support (Help → Report a problem / the login screen's "Get more help") is the route.
- Posted this week: 2 (old-money steal 1 Dec 03:53, sweaters 1 Dec 22:10). All time: 5 reels, best guess-the-price-polos 1 like / 2 comments; the other four 0/0. Likes only (insights still blocked). Far too thin to learn from: no format/hook/music/hashtag/voiceover changes; strategy.json untouched. No track has 4+ uses.
- Retired as inaccurate this week: 3 (cargos and sneakers: price rose after Black Friday; date-night steal: linen shirt 404). QC failed 5 of 12 reels this week (2 versus blank frame, sampling bug fixed 4 Dec; flannel drop empty half + hidden prices, fixed 4 Dec; office-smart steal: flannel + quilted pants and a loafer photo of trousers).
- Fixed: office smart and old money steal looks now avoid flannel/plaid/check/quilted/parachute/puffer pieces (style.json); steal and drop reels now get the shoe-only gallery photo for footwear like versus (render-all.mjs).
- New: while Instagram is blocked (dm.json accountBlocked), telegram.mjs posts the newest QC-passed reel (≤5 days old, live price re-check) on Telegram alone, 1 per run, so the channel isn't dead during a lock. TG_WHEN_IG_BLOCKED=0 turns it off.
- Style: refreshed against Ape to Gentleman winter trends, Underrated Club India 2026, Esquire India winter; still agrees with the 6 Dec trend-scout lists. 294 in / 118 core / 35 out (all slim/stretch chinos or cartoon/typography prints, correct). Bear House steal candidates: footwear is the thin piece (office smart 3, old money 5, date night 5; none under ₹2,000).
- Stores: Bacca Bucci and Neemans both have readable Shopify feeds from GitHub (Probe store, HTTP 200) and run their affiliate programs on vCommission. Added to sources.json disabled. Turn on the day vCommission approves Paras for them (fill sneaker/loafer collections + affiliate template).
- Accuracy spot-check (live catalogue 03:47 UTC today): sweaters-under-2-999 all 4 prices match (₹2,599/2,799/2,599/2,799). The two steal reels from 30 Nov / 1 Dec are now stale (sale ended: polo ₹999→1,424 sold out, trousers ₹1,299→2,079, sneakers ₹2,279→2,799 sold out). Not a code bug: posted reels can't be edited; the site hides them and DMs quote live prices. Photos not re-checked by eye (store unreachable from this sandbox).
- Research: Reels ranking still watch time/completion, sends per reach and originality (no hashtag signal; aggregator/repost penalty widened Apr 2026). Nothing new worth building while nothing can post; no new format this week.

## 2026-12-07 daily check
- STILL BLOCKED (day 5): today's Daily reels (chain dispatch 03:47 UTC, on time) failed to post which-fit-wins-winter-layers with the same Graph API "Object with ID 17841461989685675 does not exist / missing permissions". Nothing on Instagram since 1 Dec 22:10 UTC. No Instagram/Meta mail in Gmail in 3 days. rampPaused stays true; auto-plan guard held (no new reels planned).
- BUG (new Telegram-when-blocked path, first real run): "can't parse entities: Unclosed start tag at byte offset 919". Cause: telegram.mjs cut the raw HTML caption at 1,024 chars; the 6-item versus caption is ~2,500 raw chars because of affiliate hrefs, so the cut landed inside an <a href>. Telegram's limit counts visible text only. Fixed: fitCaption() measures visible text and drops whole item lines if ever needed (never cuts HTML). Dispatched post.yml with instagram=no so the reel goes to Telegram today.
- Scheduler: Extra posts' 6 Dec slot fired 21:31 UTC (~7.7 h late, idle, paused=1). Chain on time; no backstop needed.
- Spot-check: store unreachable from this cloud check again (curl 000); Telegram/Instagram both re-check prices live before posting.
- Checks: tsc/site/mock auto not run (no node_modules in this sandbox and the change only touches telegram.mjs, which none of them load); node --check + a caption unit test passed.
- Second bug found while testing: post.yml's gate `dispatch || date && not-paused` parsed as `(dispatch || date) && not-paused`, so a manual dispatch was idle whenever rampPaused (the comment says dispatch always goes). Fixed the braces; scheduled slots still idle while paused and tick.sh still checks rampPaused itself before dispatching.

## 2026-12-08 daily check
- STILL BLOCKED (day 6): today's Daily reels (chain dispatch 03:48 UTC, on time) failed to post which-fit-wins-winter-layers with the same Graph API "Object with ID 17841461989685675 does not exist / missing permissions". Nothing on Instagram since 1 Dec 22:10 UTC. No Instagram/Meta mail in Gmail in the last 2 days. rampPaused stays true.
- Telegram-when-blocked works (7 Dec: versus msg 7, trousers drop msg 8), but today Telegram had nothing to post: both waiting reels were already sent there and the auto-plan guard still counted them as "waiting", so 0 reels were made. The channel would have gone quiet for the whole lock.
- Improved: auto.mjs's blocked guard now ignores reels already on Telegram (unless TG_WHEN_IG_BLOCKED=0) and, while blocked, plans at most 1 reel/day (was 2), so Telegram gets one fresh reel a day without burning the no-repeat window. Tested with mock auto (both branches) + tsc + site.
- Scheduler: Extra posts' 7 Dec 13:47 UTC slot fired 03:13 UTC 8 Dec (~13.5 h late, idle, paused=1). Daily reels chain on time; no backstop needed. Comment to DM long-poll run in progress (normal, 345-min job).
- Spot-check: store unreachable from this cloud check again (fetch failed); live price re-checks run before every post. Feeds from GitHub today: 176 in stock; thin types: jeans 2, loafer 2, co-ord 0.

## 2026-12-09 daily check
- STILL BLOCKED (day 7): today's Daily reels (chain dispatch 03:49 UTC, on time) made guess-the-price-sweaters-2 (QC 8/10), Instagram rejected it with the same "Object with ID 17841461989685675 does not exist / missing permissions". Telegram-when-blocked posted it (the 8 Dec guard fix works: one fresh reel/day reaches the channel). No Instagram/Meta mail in Gmail in 2 days. rampPaused stays true. Paras nudged at the one-week mark.
- Scheduler: Extra posts' 8 Dec 13:47 UTC slot fired 00:22 UTC 9 Dec (~10.6 h late, idle, paused=1). Daily reels chain on time; no backstop needed.
- Spot-check: store unreachable from this cloud check (proxy 403). Feed checked 03:50 UTC today: Dark olive polo neck sweater (alejandro-dkol) ₹2,799, 6 sizes in stock, image from the same product: matches the reel. Cable-knit sweaters are on-trend (style.json "cable"). Reel prices come from that same-minute feed.
- Catalogue (in stock): sweater 40, trouser 40, oversized-tee 30, flannel 14, sneaker 10; thin: loafer 2, jeans 3, shacket 1, jacket 4, hoodie 4. Fine at 1 reel/day while blocked; once the ramp resumes the planner should keep avoiding loafer/jeans-led reels until Bacca Bucci/Neemans (vCommission) are on.
- QC idea "MRP strikethrough on the reveal": already built (ProductReel shows mrp when the feed has a compare-at price); today's three sweaters simply have no MRP in the feed. "Use @wellpriced.fit consistently": the footer's t.me/wellpricedfit is the Telegram handle (Telegram allows no dots), so not a bug. No code change today.

## 2026-12-10 daily check
- STILL BLOCKED (day 8): today's Daily reels (chain dispatch 03:47 UTC, on time) retried guess-the-price-sweaters-2 on Instagram: same "Object with ID 17841461989685675 does not exist / missing permissions". Nothing on Instagram since 1 Dec 22:10 UTC. No Instagram/Meta mail in Gmail since 9 Dec. rampPaused stays true.
- Telegram got nothing today: both reels planned in the last 24 h failed QC. guess-the-price-polos-2 (late 9 Dec cron, 4/10: "frame 2 black bar on the left, header cut to 'WELL'"; not reproduced, watch whether guess reels repeat it) and which-fit-wins-clean-casual-2 (today, 5/10: grey trousers cut-out kept the model's white shirt and sandals: the third versus QC fail from bottom cut-outs).
- Scheduler: GitHub's 9 Dec 03:47 UTC Daily reels cron fired 17:25 UTC (~13.6 h late) and planned the polos reel; Extra posts' 9 Dec 13:47 UTC slot fired 04:41 UTC 10 Dec (~15 h late, idle, paused=1). Chain on time; no backstop needed.
- Improved: bottoms in versus/drop reels now cut out to just the garment (rembg u2net_cloth_seg "lower" mask multiplied into the isnet cut-out). A guard falls back to the plain cut-out when the garment mask doesn't cover ≥94% of the subject between waistband and hem: on 7 catalogue bottoms, 4 came out clean (nival-gy, bees-br, car-sara, elyra-lb) and 3 dark/black pairs were rejected (mangled masks). Re-rendered today's clean-casual versus locally: both trouser tiles now show only trousers. CI cache key renamed to u2net-isnet-cloth-seg so the 176 MB cloth model gets cached (it only downloads when a reel has a bottom).
- Weekly review: tops still show the model's pants. cloth_seg "upper" was clean on a polo but bled into matching dark joggers on a dark tee (same-colour confusion), so it's not switched on for tops yet; needs a better guard. Also: CTA reads "Comment LINK for every link" (QC flagged it); consider "Comment LINK and I'll DM every link".
- Spot-check: store unreachable from this cloud check (proxy 403); nothing new posted to check.

## 2026-12-10 Trend scout (web only)
- Instagram skipped again: @wellpriced.fit still locked (day 8); principles.md says no Instagram browsing from automation until Paras clears it. No grid reads, no watchlist changes, no new pages.
- Web (IGI 9 Nov 2026, Elle India, DaMENSCH NYE guide) still agrees with the 6 Dec lists: leather/bomber jackets, cable/chunky knits + turtlenecks, pleated/relaxed trousers, straight/wide denim, earth tones. style.json already covers all of it (corduroy, suede, cable, turtleneck, varsity, chelsea): no change.
- Changes: insights typeBoost + trouser 1.15 (pleated/relaxed trousers in 2 current sources, 40 in stock); colours brown -> chocolate brown, + camel; planner: wedding-guest hooks only until 14 Dec, New Year's Eve / date-night hooks from 15 Dec; New Year versus idea "House party vs Club night". No format built: versus still hasn't posted, hero-item poster stays queued behind it.
- What changed vs 6 Dec: only the calendar (wedding window closing) and the trouser boost; no new evidence on formats.

## 2026-12-11 daily check
- STILL BLOCKED (day 9): Daily reels (chain dispatch 03:47 UTC, on time) retried guess-the-price-flannel-shirts-2 on Instagram: same "Object with ID 17841461989685675 does not exist / missing permissions". rampPaused stays true. Telegram has flannels (10 Dec, msg 11).
- QC false fail: oversized-tees-every-man-should-have failed 3/10 "card 01 missing image and text". The reel is fine (checked all 9 scenes by eye). Cause: QC sampled the first card at a fixed 2.6 + 1.0 s, but the Hindi voiceover stretched the hook to 3.59 s, so the sample was card 01's first frame (empty, before the spring-in). Fixed: render-all.mjs qcCardSecond() uses the voiceover's real opening-scene length (sceneSeconds[0]) for drop/product reels. Likely also explains guess-the-price-polos-2's odd 9 Dec fail. Overrode this reel's QC (marked overridden) and dispatched post.yml instagram=no so Telegram gets it today.
- Price-watch: 9 handles on old reels now 404 on thebearhouse.com (suroy, kugro-ol, looper-ol, bees-br, chili-bk, amber, hamod-bk, crags, vinson): products delisted, not a feed bug; those reels are stale and the site/DM already use live data.
- Scheduler: Extra posts' 10 Dec slot fired 04:41 UTC 10 Dec for 9 Dec (~15 h late); 10 Dec 13:47 slot has not fired as of 05:15 UTC 11 Dec (likely skipped; idle anyway while paused). GitHub's 10 Dec Daily reels cron fired 18:58 UTC (~15 h late). Chain on time; no backstop needed.
- Checks: node --check + qcCardSecond unit check (this reel 4.59 s, no-VO drop 3.6 s, flannel guess 4.87 s); tsc/site/mock auto not run (no node_modules in this sandbox; the change touches only render-all.mjs's QC sampling).

## 2026-12-12 daily check
- STILL BLOCKED (day 10): Daily reels (chain dispatch 03:47 UTC, on time) made steal-the-look-office-smart-under-5-500 (QC 8/10); Instagram rejected it with the same "Object with ID 17841461989685675 does not exist / missing permissions"; Telegram-when-blocked posted it. No Instagram/Meta/affiliate mail in Gmail in 2 days. rampPaused stays true.
- QC fail (real): trousers-every-man-should-have-2 (GitHub's late 11 Dec cron, 3/10): "sharp spikes above trouser #3, floating black scribbles next to trouser #2". Reproduced locally: the cloth-seg "lower" mask (10 Dec change) left a triangular spike and jagged notch above nival-gy's waistband; arsino-br's plain cut-out (garment mask rejected) kept detached dark specks under the 2% "separate pieces" threshold.
- Fixed in cutout.py: flat_waist() starts the garment at the first row spanning ~90% of the hip width (clean straight waistband); drop_specks() erases detached bits <2% of the main piece on every cut-out. Re-ran all 4 trousers: spike and specks gone, looper/besto unchanged. tsc, site and mock auto pass.
- Spot-check: store unreachable from this sandbox (proxy 403). Today's feed (03:48 UTC): pharoh-wh ₹1,299, arsino-br ₹1,359, krolo-gy ₹2,599, all in stock, names match the look. Knit sweatshirt, textured trousers, suede loafers: on-trend per style.json. QC idea for later: steal hero photo vs trouser colour should match; brown trousers with tan/brown loafers rather than grey.
- Catalogue in stock 276: trouser 40, sweater 40, oversized-tee 31, flannel 20; thin: loafer 2, jacket 3, hoodie 4, jeans 4. Fine at 1 reel/day while blocked.
- Scheduler: GitHub's 11 Dec Daily reels cron fired 20:11 UTC (~16.4 h late); Extra posts' 10 Dec slot fired 06:50 UTC 11 Dec (~17 h late); 11 Dec 13:47 slot not fired yet (idle anyway while paused). Chain on time; no backstop needed. Weekly review: GitHub cron lateness is now 10-17 h every day; only the chain/tick keeps us on time.

## 2026-12-13 daily check
- STILL BLOCKED (day 11): Daily reels (chain dispatch 03:47 UTC, on time) made steal-the-look-streetwear-under-5-500 (QC 8/10); Instagram rejected it with the same "Object with ID 17841461989685675 does not exist / missing permissions"; Telegram-when-blocked posted it. No Instagram/Meta/affiliate mail in Gmail in 2 days. rampPaused stays true.
- QC fail (real): sweaters-every-man-should-have (GitHub's late 12 Dec cron, 2/10) "product #1 shows only a cropped floating head". Reproduced: vicente-bk is a close-up where the black ribbed sweater fills the frame, and isnet kept only the face. The 2%-pieces / 8%-area guards can't see it (one clean piece, 13% of the frame).
- Fixed in cutout.py: missed_top() runs u2net_cloth_seg "upper" on every photo; if the top fills >=15% of the frame and the cut-out covers <50% of it, the cut-out is rejected and the reel uses the framed photo. Measured on 119 Bear House catalogue photos first: only vicente-bk trips it (coverage 0.00; next lowest big top 0.84). ~8 s/photo extra on CPU. tsc, site and mock auto (drop reel, QC 7/10) pass.
- Spot-check: store unreachable from this sandbox (proxy 403). Today's look came from the 03:48 UTC feed: pharoh ₹1,299 (MRP 1,999), car-sara ₹1,359 (MRP 1,699), bearcourt-dkbr ₹2,799. High-neck relaxed sweatshirt, straight cargos, clean low-top sneakers: on-trend for streetwear. QC note: hero photo shows denim, grid shows grey cargos (same idea as yesterday's colour-match note) -> weekly review.
- Scheduler: GitHub's 12 Dec Daily reels cron fired 18:59 UTC (~15.2 h late); Extra posts' 12 Dec 13:47 UTC slot not fired as of 05:50 UTC 13 Dec (likely skipped; idle while paused). Chain on time; no backstop needed.
