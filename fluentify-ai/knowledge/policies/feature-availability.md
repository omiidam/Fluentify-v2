# Feature Availability

This matrix comes from the actual code. "Free limited" means the section is gated by the lesson access policy with a free subset; the exact free count (`free_open_per_group`, default 2, range 0–50) can be changed by an admin. Kids bypass the adult lesson policy. No feature in this list is marked PLANNED or DISABLED by us; partially implemented features are marked.

## Adult Features

| Feature | Free | Premium | Gate / limit | Status |
|---|---|---|---|---|
| Home dashboard | Yes | Yes | None | IMPLEMENTED |
| Fluenty AI chat | Yes | Yes | 5 msg/day free, 25/day Premium; server `/api/chat` counts per signed-in user or guest device (local `Seed` meter offline) | IMPLEMENTED |
| Fluenty Agent tools | Yes (signed-in data) | Yes (signed-in data) | Reads own profile/level/progress/plan/tasks/subscription/features and gated content; approved navigation; daily-goal update needs explicit confirmation and is adult-only; data limited to synced server records | IMPLEMENTED |
| Today's English | Yes | Yes | None | IMPLEMENTED |
| Level check | Yes | Yes | Adults only; AI evaluation needs server | IMPLEMENTED |
| Study plan | Yes | Yes | Adults only; AI refine best-effort | IMPLEMENTED |
| Learning path | Yes | Yes | Adults only; tile needs placement | IMPLEMENTED |
| Vocabulary | Limited | Full | Default `limited`: first N domains overall free (N=2 default) | IMPLEMENTED |
| Grammar | Limited | Full | Default `limited`: first N lessons per level free (N=2) | IMPLEMENTED |
| Listening conversations | Limited | Full | Default `limited`: Travel topic only | IMPLEMENTED |
| BBC Learning English | No | Yes | Default `premium`: all free locked | IMPLEMENTED |
| Reading strategies | Limited | Full | Default `limited`: first strategy only (fixed 1) | IMPLEMENTED |
| Mini stories | Yes | Yes | Not gated | IMPLEMENTED |
| Books | Limited | Full | Default `limited`: first lesson of each book free (fixed 1) | IMPLEMENTED |
| Everyday Sentences (Say) | Yes | Yes | Not gated | IMPLEMENTED |
| Sentence Analyzer | Yes | Yes | None | IMPLEMENTED |
| Review / mastery | Yes | Yes | None | IMPLEMENTED |
| Practice drawer (5 drills) | Yes | Yes | Adults only; no Premium gate found | IMPLEMENTED |
| Weekly quiz | Yes | Yes | Needs minimum weekly items/window | IMPLEMENTED |
| Writing | Yes | Yes | Integrated in level/lessons/quiz; no standalone panel | PARTIALLY_IMPLEMENTED |
| Speaking | Yes | Yes | Integrated; no standalone course; level speaking unscored | PARTIALLY_IMPLEMENTED |
| Account/settings | Yes | Yes | None | IMPLEMENTED |
| Subscriptions/store | Yes | Yes | Upgrade request/queued; payments not configured | PARTIALLY_IMPLEMENTED |
| Progress tracking/sync | Yes | Yes | Sync needs signed-in server account | IMPLEMENTED |
| Kids/Adults band switch | Yes | Yes | Reloads/repaints; local band can differ from server audience | IMPLEMENTED |

## Kids Features

| Feature | Availability | Gate | Status |
|---|---|---|---|
| My home (kpanel) | Kids | None | IMPLEMENTED |
| Kid vocabulary/grammar/listening/reading/stories/sentences | Kids | Adult lesson gates bypassed | IMPLEMENTED |
| Daily review | Kids | None | IMPLEMENTED |
| Sentence builder | Kids | None | IMPLEMENTED |
| Say the word | Kids | Needs mic/recognizer | IMPLEMENTED |
| Story maker | Kids | None | IMPLEMENTED |
| Parent report | Kids | Local/device report; print | IMPLEMENTED |
| Hero Quest / Word Quest / Crossword | Kids | Kids-only guards | IMPLEMENTED |
| Level check / path / books / practice / weekly quiz / adult review deck | Not for kids | Adult-only hooks | Not available to kids |

## Content Access Policy Defaults (`server/lessons.js`)

Sections: `vocabulary`, `grammar`, `listening`, `bbc`, `reading`, `books`. Modes: `open` (all free), `limited` (free set), `premium` (all free locked). Defaults: `vocabulary: limited`, `grammar: limited`, `listening: limited`, `bbc: premium`, `reading: limited`, `books: limited`. `free_open_per_group` default 2; reading and books use fixed 1.

## Gated Content Routes

`/api/vocabulary`, `/api/vocabulary_index`, `/api/vocabulary_theme`, `/api/vocabulary_search`, `/api/grammar`, `/api/bbc`, `/api/listen_map`, `/api/daily`, `/api/reading`, `/api/reading_loop`, `/api/books` are gated per caller entitlement. Public routes such as `/api/stories`, `/api/phrases`, `/api/path`, `/api/level_test`, and `/api/kids` are not in `GATED`; `/api/listening` is served with per-topic lock metadata and the client applies the listening gate for locked topics. GATED in `server/content.js`: `/api/vocabulary`, `/api/grammar`, `/api/bbc`, `/api/listen_map`, `/api/daily`, `/api/reading`, `/api/reading_loop`, `/api/books` (prefix gating also covers vocabulary index/theme/search). The client repeats gates before rendering locked content.

## Source References

- `server/lessons.js`, `server/content.js`, `server/api.js` (`entitlementFor`)
- `web/app/main-core.js` (`lessonPlan`, `apply*Gate`)
- `web/premium.js`, `web/app/main-mid.js` (PANEL_ON_OPEN kid/adult branches)
- `server/db.js` (`DEFAULT_FLAGS`)
