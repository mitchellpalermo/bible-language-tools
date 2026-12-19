# bible-language-tools

Monorepo for [greek.tools](https://greek.tools) and [hebrew.tools](https://hebrew.tools) — biblical language learning apps built with Astro 5, React 19, Tailwind 4, and Cloudflare Pages.

## Structure

```
apps/
  greek-tools/   — greek.tools (production, all 8 features complete)
  hebrew-tools/  — hebrew.tools (in development, see ROADMAP.md)
  landing/       — the parent "Bible Language Tools" page linking to both (static, see apps/landing/CLAUDE.md)
packages/
  shared/        — language-agnostic utilities shared by both apps
  dev-tasks/     — `pnpm shots` and `pnpm checks`: PR screenshots and the repo's checks, as scripts
```

## Running the apps

```bash
pnpm install            # install all workspace dependencies from repo root

pnpm dev:greek          # start greek-tools dev server
pnpm dev:hebrew         # start hebrew-tools dev server

pnpm dev:landing        # start the landing page dev server

pnpm build:greek        # build greek-tools for production
pnpm build:hebrew       # build hebrew-tools for production

pnpm test               # run all tests across all packages
pnpm typecheck          # typecheck all packages

pnpm checks             # the data checks: corpus gate, --check scripts, verses, pins
pnpm checks ci          # everything both CI workflows run, in one report
pnpm shots capture <list.json> --before main   # screenshots from a shot list, locally
pnpm shots pr <N>       # capture a PR body's ```shots block and write the table back (CI runs this)
```

To work on a single app directly:

```bash
cd apps/greek-tools
pnpm dev
pnpm test:run
pnpm typecheck
```

## packages/shared

Contains logic that both apps use. Import via the `@tools/shared` workspace package:

```typescript
import { newCard, nextSRS, recordReview } from '@tools/shared/srs';
import { createQuizSettings } from '@tools/shared/quiz-settings';
import NumberToggle from '@tools/shared/components/NumberToggle';
```

### What's in shared

| Export | Description |
|--------|-------------|
| `@tools/shared/srs` | SM-2 spaced repetition algorithm, types, and pure stats functions |
| `@tools/shared/daily` | `dayIndex()` verse-of-the-day cycling and the `createDailyStreak(storageKey)` read-it-daily streak |
| `@tools/shared/daily-dose` | The Daily Dose of Scripture feed behind both apps' `/daily`: `createDailyDoseSource({ categoryId, toVerse, cacheKeyPrefix })`, `parseLessonTitle`, and `cspAllowsDailyDose` for each app's `_headers` test. Each app keeps only its category ID and book names |
| `@tools/shared/sync-merge` | Merge rules for cross-device sync: SRS cards, study stats, the attempt log (`mergeAttempts`, a union by id) and ladder progress (`mergeLadderProgress`, max per rung) |
| `@tools/shared/quiz-settings` | `createQuizSettings(storageKey, overrides?)` factory for persisting quiz difficulty; `overrides` sets one app's defaults |
| `@tools/shared/paradigm-quiz` | The paradigm quiz engine — `TableModel`, `getQuizCells`, `applyDensity`. Which tables exist and how an answer is graded stay in each app |
| `@tools/shared/custom-decks` | Custom flashcard decks (#225, both apps since #242): the `CustomDeck` shape with its optional `source`, `createCustomDeckStore(storageKey)`, `mergeCustomDecks` (with tombstones), `parseDeck`/`parseDeckList` for storage and request bodies, `deckFromRow`/`rowFromDeck` for the `custom_decks` table, and the selection helpers `findDeck`, `wordsInDeck`, `deckRestartPart`. See "Custom decks" below |
| `@tools/shared/deck-source` | What a deck built from a book or passage knows about its text (#267, #270): `buildDeckSourceIndex` (each card's occurrences, and the chapters they fall in), `wholeBookSource`, `describeSource`, `spansChapters`, `COMMON_WORD_THRESHOLD`, and `createDeckChapterMemory(storageKey)`. See "Decks built from the text" below |
| `@tools/shared/use-deck-source` | `useDeckSource(source, load)` — fetch and index a deck's text, with the stale-response guards |
| `@tools/shared/use-sourced-deck` | `useSourcedDeck(deck, load, memory)` — everything `/flashcards` needs for a sourced deck: the chosen chapters per deck, narrowing, the picker's counts, the restart part, the occurrences |
| `@tools/shared/textbooks` | Textbook chapter decks: `createTextbookQueries` (which words a set of chapters holds, and the counts the picker shows) and `describeChapters`. See "Textbook chapter decks" below |
| `@tools/shared/deck-selection` | `createDeckSelection({ storageKey, textbookIds, … })`: the stored choice of deck, chapters and categories, plus `effectiveSelection` and `selectedTextbook` |
| `@tools/shared/tombstones` | Deletion by tombstone for any synced list: `mergeTombstoned`, `pruneTombstones`, `isLive`, `stampOf`, `TOMBSTONE_TTL_DAYS`. Decks and focus passages delegate to it. See "Custom decks" and "Focus passages" below |
| `@tools/shared/focus-passages` | Focus passages (#226): the `FocusPassage` shape, `createFocusPassageStore(storageKey)`, `mergeFocusPassages` (with tombstones), `parsePassage`/`parsePassageList`, range arithmetic (`rangeError`, `versesInRange`, `verseCounts`, `formatPassageRef`) and the maturity bands. See "Focus passages" below |
| `@tools/shared/flashcard-settings` | `createFlashcardSettings(storageKey)` factory for what the flashcard face shows before you answer |
| `@tools/shared/flashcard-session` | `shuffle`, `nextRound` and `requeueMissed` — pure flashcard queue rules: Endless mode's reshuffle, and the drill modes' re-queue of a missed card. Used through `use-flashcard-session` |
| `@tools/shared/use-flashcard-session` | `useFlashcardSession<T>()` — the flashcard session engine: dealing, SRS grading, drills, Endless, typed answers, the keyboard. Both apps' `Flashcards.tsx` run on it. See "The flashcard session engine" below |
| `@tools/shared/gloss-answer` | `checkGlossAnswer(input, gloss, options?)` — marks a typed English gloss: any one sense, a four-letter start, or one slip. Both apps' Type mode uses it; `separators` and `variants` let an app fit its own gloss wording (hebrew.tools accepts "wrote" for "he wrote") |
| `@tools/shared/use-stored-state` | `useStoredState(load, fallback, save?)` and `useHydrated()` — state seeded from storage without breaking hydration. See "Hydration" below |
| `@tools/shared/parse-drill` | Parsing practice (#82), the part that is not about a language: `propertyAccuracy` (each field over the forms that asked it), `scoreColor`, `SESSION_LENGTHS`, `toggleValue`. See "Parsing practice" below |
| `@tools/shared/parse-before-reveal` | Parse first in a reader (#204, #191 to come): `useParseFirstSession()` (the mode, off on every visit and never stored, and which words were attempted this visit) and `wordKey`. See "Parse first in the reader" below |
| `@tools/shared/step-drill` | The step-gated drill engine: `stepDrillReducer`, `isCleanPass`, and `canSkipScaffold` / `createStepDrillHistory(storageKey)` for speed mode. See "The step-gated drill" below |
| `@tools/shared/ladder` | The paradigm ladder (#186): `rungStates`, `isCleanWrite`, `recordWrite`, `newlyUnlocked`, `isLadderProgress`, and `createLadderProgress(storageKey)`. See "The paradigm ladder" below |
| `@tools/shared/attempt-log` | `createAttemptLog(storageKey)` — every checked answer, by concept and id, for the mastery levels (#187) — plus `parseAttempt` and `planAttemptPush` for syncing it. See "The attempt log syncs on its own" below |
| `@tools/shared/pdf-export` | The translation-practice PDF behind both apps' `/export`: `buildTranslationPDF({ verses, fontBytes, direction, shaping, ... })`, `wrapWords`, `clusterShaper`. See "The export PDF" below |
| `@tools/shared/today` | Today's Session (#184): `buildTodayPlan` (fill a time budget, due before weak before new), `canStartNext` and `createActiveClock` (the budget while it runs), `summarizeSession`. See "Today's Session" below |
| `@tools/shared/study-streak` | `createStudyStreak(storageKey)` — days with a finished Today session — and `mergeStudyStreak` for sync |
| `@tools/shared/components/TodaySession` | `BudgetPicker` (20 / 45 / 90 minutes) and `SessionSummaryCard` (React) |
| `@tools/shared/reader-settings` | Reader settings (#290): `createReaderSettings(storageKey, textDefaults)` (the popup's parsing, gloss and frequency switches plus an app's own text switches), `mergeReaderSettings`, `syncableReaderSettings`, `popupSettingsOf`, and the one-time notices (`markNotice`, `noticeVisit`, `NOTICE_SHOWS`). See "Reader settings" below |
| `@tools/shared/use-reader-settings` | `useReaderSettings(store, onToggle?)` and `useOneTimeNotice({ store, id, isReturning, markNotice })` |
| `@tools/shared/test/hydration` | `hydrationErrors(ui, { seed })` — test helper: server-render with storage hidden, seed, hydrate, return every mismatch React reports |
| `@tools/shared/apple-sign-in` | Sign in with Apple's settings and client secret: `readAppleConfig(env)` (null unless all four `APPLE_*` values are set), `resolveAppleCredentials(env)` for the auth route, the ES256 signing and its per-isolate cache. See "Sign in with Apple" below |
| `@tools/shared/origin-check` | `crossSiteRefusal(request)` — Astro's cross-site form check, run by each app's middleware with Apple's callback exempt; `CROSS_SITE_POST_PATHS`. See "Sign in with Apple" below |
| `@tools/shared/reset-progress` | `resetSrsProgress` and `isResetConfirmed` — erase the SRS store, this browser first, then the account copy via `DELETE`; a server failure never undoes the local reset |
| `@tools/shared/nav` | `NavLink` type and the active-route predicates the nav renders with |
| `@tools/shared/nav-menu` | `initNavMenu()` — DOM controller for the mobile drawer |
| `@tools/shared/ink` | Stylus writing engine — stroke capture, palm rejection, smoothing, variable-width rendering, geometric scoring, and the `ScriptPack` type |
| `@tools/shared/components/InkCanvas` | The writing surface (React) |
| `@tools/shared/components/WritingGrid` | The row of per-letter guide boxes a word is written into (React) |
| `@tools/shared/components/SiteNav.astro` | The site navigation for both apps (see below) |
| `@tools/shared/components/MorphWordmark.astro` | The footer's "hebrew tools" / "greek tools" that slides into the original language on hover (see "Clipping boxes size from their content" below) |
| `@tools/shared/components/DeckBuilder` | List, create, edit and delete custom decks over a vocabulary the app passes in, and, given `fromBook`, make one from a whole book (React; inline-styled, accent passed in) |
| `@tools/shared/components/SourceVerse` | The verse on reveal (#267): one occurrence with its reference, "1 of 38 in Galatians", arrows, and the fold for very common words. The app draws the verse (React; inline-styled) |
| `@tools/shared/components/ChapterPicker` | The textbook chapter picker: one summary button, opening to a grid of chapters (React; inline-styled, accent passed in) |
| `@tools/shared/components/PassagePicker` | Book, start and end menus for a verse range, sized by the verse counts the app passes in (React; inline-styled) |
| `@tools/shared/components/GradeButtons` | The Again/Hard/Good/Easy answer row, with per-grade interval previews (React) |
| `@tools/shared/components/DrillButtons` | The Missed / Got it answer row for the drill modes, which schedule nothing (React) |
| `@tools/shared/components/ResetProgress` | The account page's "Danger zone": open, type RESET, erase. Each app wraps it in `src/components/ResetProgress.tsx` with its own list of what is erased and kept (React) |
| `@tools/shared/components/ParseDrill` | `ParseProgress`, `ParseSelect` (one field's choices), `ParseFeedbackRow` and `ParseVerdict` (the marks), `ToggleChip`, `SessionLengthPicker` and `ParseResults` — both apps' `/parse` (React) |
| `@tools/shared/components/InlineParseQuiz` | The parse quiz drawn under a verse being read: both apps' `/daily`. The rounds, the target word for the page to highlight, scrolling into view, Close quiz and the results; the app passes its own question, feedback and grading (React) |
| `@tools/shared/components/ParseBeforeReveal` | The dialog a tapped verb opens in parse-first mode: the app's question, "Show me", then the app's feedback as the reveal (React; inline-styled, in a portal) |
| `@tools/shared/components/StepDrill` | `StepList` (the step row; locked steps stay visible) and `RuleFeedback` (a miss names the rule and links to it) (React) |
| `@tools/shared/components/Ladder` | `LadderRungList` — the rungs in order, locked ones visible with what opens them and an "Open anyway" button (React) |
| `@tools/shared/components/ReaderSettingsPanel` | The readers' "Reader settings" button and its panel of switches, in groups (`popupSettingsGroup` is the Word popup group both sites show), with an optional one-time notice under the button (React; inline-styled, accent passed in) |
| `@tools/shared/components/StudyOptions` | The flashcard pages' "Study options" button (#295): a one-line summary of what is set, opening to the settings it folds. `summaryText` joins the summary. See "Study options fold the settings" below (React; inline-styled, accent passed in) |
| `@tools/shared/components/ScrollIntoView` | A wrapper that scrolls itself into view on mount when it is not already on screen; both apps wrap the flashcard answer row in it (React) |
| `@tools/shared/scroll-into-view` | `scrollIntoViewIfNeeded(el)` and `isFullyInView` — measured against the visual viewport, no smooth scroll under reduced motion |
| `@tools/shared/test/study-options` | `openStudyOptions()` / `closeStudyOptions()` — test helpers that open or close the panel only if needed |
| `@tools/shared/components/ToggleSwitch` | Labelled on/off switch — `role="switch"`, app accent passed in (React) |
| `@tools/shared/components/NumberToggle` | Sg/Pl pill toggle (mobile only) |
| `@tools/shared/components/EndingsToggle` | Full forms / Endings only toggle |
| `@tools/shared/components/SectionHeading` | Anchor-linked section heading |
| `@tools/shared/components/DescriptionBar` | Hover description bar for paradigm tables |

### Adding to shared

Only add to `packages/shared` if the code is genuinely language-agnostic. Styling via CSS variables (`var(--color-primary)` etc.) is fine — both apps share the same design token names.

**Give every token a literal fallback: `var(--color-grape, #7C3AED)`.** Sharing a token *name* is not the same as both apps emitting that token. Tailwind 4 tree-shakes theme variables no utility class references, so hebrew-tools declares `--color-grape` in `global.css`, uses it nowhere, and resolves it to the empty string at runtime — which rendered `GradeButtons`' Easy button with no tint, no border and inherited text, on a page where the other three were fine. The failure is silent and per-app, so it only shows up in a screenshot of the app that happens not to use the token.

Note this compounds with the Tailwind scanning problem below: a shared React component cannot rely on utility classes *or* on bare tokens. `GradeButtons` is therefore styled entirely inline with fallback-bearing tokens, which is the pattern to copy.

Each app's localStorage storage functions stay app-specific (different key namespaces). Only the pure algorithm and UI components belong in shared.

**Where a module does need storage, the shape is a factory over a key**, not a hardcoded one — `createQuizSettings(storageKey)`, `createFlashcardSettings(storageKey)`, `createDailyStreak(storageKey)`. Both apps run the feature; neither may read the other's progress. A student who studies Greek and Hebrew has two streaks, and a shared key would let either one carry the other.

`SiteNav.astro` and `MorphWordmark.astro` are the `.astro` components in the package; the rest are React.

### Clipping boxes size from their content

An `overflow: hidden` box that animates text in and out must take its size from
the text it clips, in the font that text renders in — never from a hidden
"sizer" copy of one hand-picked word. The footer wordmark used to do that: each
word's box was sized by an `invisible` copy of the Hebrew word in the inherited
Latin font, which came out narrower than both "hebrew" and "עִבְרִית", so
hebrew.tools' footer showed sliced-off letters (Oct 2026). greek.tools had the
same markup and fit with 0.3px to spare. `MorphWordmark` now stacks both faces
in one grid cell (`grid-area: 1 / 1`), so the box is always the wider of the two.
Each app's `e2e/footer.spec.ts` measures every face against its box at both
viewports, at rest and on hover. Astro components import from a workspace package like any other — the export just has to be listed in `packages/shared/package.json` with its `.astro` extension.

### Site navigation

Both apps render `@tools/shared/components/SiteNav.astro` inside their layout header. It is the only navigation implementation: a desktop link row at `md` and above, and below that a hamburger trigger with a slide-in drawer. There is deliberately **no bottom tab bar** — it capped greek.tools at six destinations and suppressed the footer on mobile.

Adding a destination means adding one entry to that app's `navLinks` array in `Layout.astro`. Nothing else needs touching; the desktop nav, the drawer, and active-route highlighting all read the same list.

**The Study group is built from one list per app** (#229): `src/lib/study-modes.ts` exports `studyModes`, `Layout.astro` takes the Study children from it with `studyNavChildren(studyModes, ...)`, and `pages/study.astro` draws a card for each. A new study mode is one entry there, and it gets its card and its nav child together. `src/test/study-modes.test.ts` in each app runs `studyModeProblems` (`@tools/shared/study-modes`), which fails when the nav or the hub stops reading the list, when a mode has no page, or when a shared mode is named differently from the other app (`STUDY_LABELS`: Flashcards, Paradigms, Parse). Things that are not modes (hebrew.tools' Today, the routine the modes make up) go in `studyNavChildren`'s second argument and get their own panel on `/study`.

**There is no `/quiz` hub in either app.** greek.tools dropped it: it was one extra tap in front of Paradigms and Parse, hebrew.tools never had one, and a hub that hides modes is how `/study` lost them. `/quiz` redirects to `/study`. Page titles and nav labels agree (Paradigms, Reader); a quiz-type split can come back as a card's detail text, not a route.

Things to know before changing it:

- **A `NavLink` with `children` is still a link.** Both apps' Study entry points at `/study` *and* lists its sub-routes (Flashcards, Paradigms and Accent Shift on hebrew.tools), so the hub page stays reachable and the sub-routes are one tap away. **The children appear in the mobile drawer only** — the desktop row shows the group — so every study mode needs a card on its app's `/study` page as well as an entry in `children`. The children also serve as the active-path list — that's what lights Study up on `/flashcards`, replacing the old hand-written `STUDY_PATHS` constant.
- **`isNavLinkActive` is the section, `isNavLinkCurrent` is the page.** The former drives highlighting (a group heading lights on any child route), the latter drives `aria-current="page"` (so a heading and its child don't both claim it).
- **The account link keeps `data-account-link` / `data-account-label`.** Each app's inline auth-hint script corrects those on prerendered pages, which ship with no session. The hint cookie has no authority — it only swaps the label and href.
- **The drawer's `visibility` transition is stepped, not eased** (`visibility 0s linear 220ms`, and `0s` on open). `initNavMenu` moves focus into the panel in the same tick it opens it, and a mid-transition `visibility` value would leave that focus call a no-op.
- **The component is self-styled with plain CSS in a scoped `<style>` block**, not Tailwind utilities. Tailwind's content detection is per-app and does not scan `packages/shared`, so utility classes there would emit no CSS. Design tokens still work — they are CSS variables (`var(--color-primary)`), and the accent gradient is passed in per app.

`initNavMenu` (`packages/shared/src/nav-menu.ts`) is framework-free DOM wiring against the `data-nav-*` attributes, which is what makes it directly testable without a renderer. Its tests are the coverage for the menu's behaviour; the Playwright specs in each app's `e2e/navigation.spec.ts` cover the parts only a real browser can show.

### The ink engine (`packages/shared/src/ink`)

Powers `/write` — handwriting practice with a stylus. `InkCanvas.tsx` owns only DOM wiring (listeners, coalesced samples, canvas sizing, drawing); every decision worth testing lives in framework-free modules beside it, the same split as `nav-menu.ts`. Roadmap and remaining phases: `apps/hebrew-tools/ROADMAP.md` Phase 9, issues #99–#105.

Things to know before changing it:

- **Nothing in `ink/` may mention a specific language.** A script is a `ScriptPack` data file (`apps/hebrew-tools/src/data/script-pack.ts`). If a port needs an engine change, generalize it in shared — do not special-case the app.
- **Joint circles must wind opposite to the default `arc()` direction.** Segment quads emit their corners along the travel direction, which always winds one way; a default arc winds the other. Under the nonzero fill rule the overlap cancels to a hole, and every stroke renders as a dashed line. `render.ts`'s `JOINT_WINDING` and its regression test pin this.
- **Palm rejection latches.** Once any `pointerType === 'pen'` event is seen, touch stops drawing for the life of the `InkCapture`. A pen landing mid-stroke *preempts* a touch stroke and discards it — that is the hand-lands-first case, not an edge case.
- **`document.fonts.load()` must resolve before the reference glyph is drawn or rasterized.** The reference is the answer key; rendering it early shows the student a fallback letterform, and rasterizing it early *scores* against one — silently, in a way nothing downstream can detect. `loadGlyphMask()` exists to own that await; do not call `rasterizeGlyph()` directly from app code.

- **`score/` is pure except for one function.** `rasterizeGlyph` is the only thing in the scoring path that touches a canvas, and it returns `null` rather than throwing when there is none — the app must fall back to self-assessment, because a missing canvas is not a reason to stop studying. Everything that decides anything takes a `Uint8Array` and is tested without a renderer.

- **Ink and mask must normalize identically, so `GlyphMask` carries its own `padding`.** Both are fitted to their own bounds and centered, preserving aspect ratio. That convention is what lets a student write anywhere on the surface at any size; a mask normalized on different terms from the ink silently scores placement instead of letterform.

- **Bounding-box normalization sets the registration, so `scoreInk` searches over placements** (`MAX_REGISTRATION_SHIFT`, issue #114). Fitting each side to its own extremes means one stroke overshooting the reference's ceiling shifts the whole letter body, and the metrics then read that shift as letterform error — measured at 13 points of a 40 on a real alef, and 21 points on the fixture, enough to drop a correct letter from "Good match" to "Not there yet". The search is coarse-to-fine over ~74 integer offsets and costs about 0.8ms an attempt against 0.3ms without it, paid once when the student taps Compare. Three things it depends on:
  - **The objective is overlap only — `accuracy` and `coverage`.** Neither penalty may vote on the alignment it will be charged at. Let `placement` in and the search slides a qamets written under the wrong side of the פ toward its slot, trading a little accuracy for a lot of placement, which is the one error the vowel deck exists to catch. Let `spill` in and a stray tick starts steering registration. Both are measured *at* the winning offset, never as part of choosing it.
  - **The bound is what keeps "best placement" from becoming "best excuse".** 12% of the box is beyond the worst error a bounding box can induce and far short of the half-box a diacritic would travel to reach another slot. `geom.test.ts` pins both ends: an overshoot letter passes, and a mark in the holem slot still scores placement 0.
  - **An integer shift of the ink is a shifted lookup into its distance field**, which is why the transform is built once rather than per candidate. It is the only O(size²) step in an attempt; rebuilding it inside the search would multiply a score by the size of the sweep.

- **A diacritic is scored in its host's frame, not its own** — `MaskOptions.bounds` is the escape hatch from the rule above, and the only thing that makes vowel points gradeable. `rasterizeComposite(text, base)` renders both, takes the difference, and returns a `whole` mask and a `mark` mask fitted to the *same* box; `scoreInk`'s `part` option turns that into a `placement` number. A mark fitted to its own bounds is "a qamets filling the grid" and scores identically wherever it was written. Two things this depends on:
  - **`WritableGlyph.baseForm` (via `baseText()`) says what the base is.** Combining marks fall back to the pack's `combining.hostChar`; anything else — שׁ being ש plus a dot — has to declare it.
  - **The two rasterizations anchor on the leading edge, not the centre.** A composed form wider than its base (פוּ against פ, shureq) would otherwise shift the base between the two renderings, and the difference would come out a pe-shaped ghost instead of a vowel.

- **Placement is weighted as heavily as the whole shape term, and that is deliberate.** For a vowel card the point *is* the card and the host consonant is scaffolding. Without it a misplaced qamets costs about three points out of a hundred, because it is some 4% of the composed glyph's cells — `geom.test.ts` pins that the whole-mask score still reads `pass` on an attempt placement calls a miss.

- **Scoring still grades shape occupancy, not letter identity.** A ד drawn as a ר scores well. This is by design and is issue #103's job (stroke templates). Do not add heuristics to `geom.ts` that try to close it — the suggested SRS grade is a suggestion for exactly this reason, and every grade button stays live. `placement` is not an exception: it decides nothing about *what* was drawn, it asks the same "were these cells reached" question the coverage pass already asks, over cells the caller nominated.
- **A word is split into cells by a Unicode rule, not a Hebrew one.** `splitClusters` groups a base character with the combining marks that follow it, so בְּ is one cell and so is a decomposed Greek alpha with its breathing and accent — which is what lets greek.tools inherit `WritingGrid` (#105) with no engine change. Two things follow from it: a cell holds a letter *with its points*, because that is one act of writing and three cells would ask for something nobody writes; and clusters come back in **logical** order, first-written first, with `ScriptPack.direction` doing the right-to-left layout. Reversing them at the source double-reverses the moment the grid renders inside an RTL container.

- **Guide boxes are what make word mode tractable.** They remove ink segmentation from the problem entirely: the student says where each letter ends by writing it in its own box, so nothing ever has to guess where one letter stops. `WritingGrid` therefore captures no ink at all — boxes are targets and thumbnails, and tapping one binds the full-size `InkCanvas` below it (**write-big-place-small**). On a phone that is load-bearing rather than a nicety, and it also answers right-hand occlusion, which is real when writing right-to-left.

- **Ink is stored in CSS pixels, not device pixels.** The canvas scales by `devicePixelRatio` at draw time; baking that in would make saved strokes resolution-dependent.
- **Smoothing at capture time and interpolation at render time are separate on purpose.** Do not merge them — a render-grade spline applied to incoming samples rounds off real corners, and the square corner of ד is exactly what distinguishes it from ר.
- **Never assert exact equality on a smoothed coordinate.** `OneEuroFilter` computes `a * value + (1 - a) * prev`, which for a constant input is that constant in real arithmetic but lands a ULP either side of it in floating point, for roughly 8% of the timestamp deltas a DOM happens to produce. `InkCanvas.test.tsx` asserted `p.y === 10` on a horizontal stroke and duly passed locally while failing in CI. Use `toBeCloseTo`. Exact equality is still right for values the engine only *copies* — `stroke.test.ts`'s zero-length resample case is asserting that they are copies.

### What the card front gives away

`@tools/shared/flashcard-settings` holds one boolean, `showPartOfSpeech`, and
each app binds it to its own storage key in `src/lib/flashcard-settings.ts`
(`hebrew-tools-flashcard-display-v1`, `greek-tools-flashcard-display-v1`). It is
a display preference, not a filter: it changes nothing about which cards are in
the deck, what is due, or how anything is scheduled, so it is local to the
browser and never synced — same reasoning as hebrew-tools' `deck-selection.ts`.

Two things about it that are pedagogy rather than plumbing:

- **The default is hidden, and the default is the point.** "noun" narrows a word
  to a fraction of the lexicon before the student has recalled anything, and
  "verb" on a form they were meant to parse hands over the one fact the card was
  asking for. The toggle exists for people who want the hint, not the other way
  round.
- **Hiding it withholds a hint, not the information.** The part of speech still
  appears with the answer — the same `<p>`, in the same place, rendered on
  reveal instead of on the front. Deleting it from the card outright would cost
  a fact worth having once recall is over. greek-tools reveals via either route
  (`revealed` covers both the flip and a checked typed answer), and its English →
  Greek direction is untouched: the front is the gloss there, so there is no
  such line to withhold.

### The export PDF

`@tools/shared/pdf-export` lays out the PDF that greek.tools (#62) and
hebrew.tools (#227) both offer at `/export`: a heading, each verse's words
wrapped to the page, and ruled lines under every line for the student's
translation. An app supplies verses as lists of strings already in print form,
a font, and a direction; the module owns the page.

- **`pdf-lib` discards glyph positions, so pointed Hebrew needs `shaping:
  'clustered'`.** pdf-lib takes only glyph ids out of fontkit's layout. A vowel
  point or accent is a zero-width glyph the font places with GPOS, so without the
  positions every mark lands on the pen position and the Hebrew is unreadable.
  `clusterShaper` shapes one base-plus-marks cluster at a time, left-to-right,
  draws each glyph at fontkit's offset, and does the right-to-left placement of
  the clusters itself. Do not "simplify" it into one `drawText` per word, and do
  not hand a whole RTL string to fontkit's `layout`: it returns the glyphs
  already reversed with offsets computed for the logical order, which displaces
  the marks. The check is a rendered page (`pdftoppm -r 300`), not a thumbnail.
- **The script font may have no Latin.** Noto Sans Hebrew has none, so hebrew.tools
  passes `chromeFontBytes` (`public/fonts/NotoSans-Regular.ttf`, the face greek.tools
  uses) for the heading, verse numbers and watermark, and the two PDFs share one
  typographic voice. Greek's font covers both and passes `chromeFont: 'script'`.
  The page is greek.tools' mirrored: the reference stays at the left margin, the
  book's Hebrew name (`titleScript`, in the BHS form) takes the right,
  and chapter headings and verse numbers sit at the right with the Hebrew. Hebrew is
  set at 18/30pt against Greek's 13/18 because its points and accents need the room.
- **Embed the whole font, never a subset**, and pass `requiredCodePoint` so a
  font that lacks the script fails the export instead of printing blank boxes.
  `doc.save` leaves object streams off so a test can read `/BaseFont` and see
  which face went in.
- **hebrew.tools ships `public/fonts/NotoSansHebrew-Regular.ttf`** (SIL OFL,
  from notofonts/notofonts.github.io); the export fetches it same-origin, which
  the CSP's `connect-src 'self'` allows. `loadHebrewFont` rejects a response that
  is not a TrueType or OpenType file, since a host can answer a missing font with
  an HTML page at HTTP 200.
- **Maqqef-joined words print as one token** (`accentUnits`, as in the reader) so a
  line never breaks inside one. Consonants-only text removes points with its own
  list rather than `stripNikud`, whose range also takes the maqqef.

### The step-gated drill

`@tools/shared/step-drill` runs one item through a fixed sequence of steps,
each checked before the next unlocks (#185 on hebrew.tools, #198 to come on
greek.tools). An app supplies the steps, the checks and the rule text; the
module and `components/StepDrill` own the gate. Nothing in either names a
language. Rules that are pedagogy rather than plumbing:

- **A step is scored on its first try.** A miss leaves it open with the
  feedback in view, so the second try is not unaided recall. Only the first
  try is logged and counted.
- **"Show me" fills in the answer and counts as a miss**, so a student stuck
  on step 1 can still reach what the item is about.
- **Speed mode is earned on evidence** — `canSkipScaffold` wants a full window
  of scaffold steps (20) at 90%. Speed mode answers no scaffold steps, so it
  stays earned until the student goes back and misses enough to lose it.
- **Every checked answer goes to the attempt log** (`@tools/shared/attempt-log`)
  from the day a drill ships, so the mastery map in #187 starts with history.
  Concept ids are stable strings; renaming one splits its history.

### Parsing practice

Both apps' `/parse` show a verb form and ask for its parse field by field,
picked from choices, then mark each field and end on a score by field (#82).
The flow, the progress bar, the choices, the marks, the settings chips and the
results screen are `@tools/shared/components/ParseDrill` over
`@tools/shared/parse-drill`. Which fields a form has, where the forms come
from and how an answer is graded stay in each app: greek.tools grades λύω
paradigm forms (`src/lib/verb-parse.ts`), hebrew.tools forms from the Hebrew
Bible against OSHB's parsing (its `src/lib/verb-parse.ts`; see its CLAUDE.md,
"Parsing practice").

- **A field that was not asked is absent, not right.** An infinitive has no
  person, so its result has no `person`, and the results screen counts each
  field over the forms that asked it. greek.tools' passage parser still folds
  "not asked" into "right" in its own adapter; that is unchanged.
- **The components are inline-styled**, so they have no hover or custom focus
  ring; a select keeps the browser's focus outline. They are drawn in the card
  color for the page background `/parse` puts them on, so inside a white card
  they need a panel in `bg-bg` behind them, as both `/daily` pages give them.
- **"Parse this verse" on `/daily` is `InlineParseQuiz`** in both apps: greek.tools'
  `VerseParseQuiz` and hebrew.tools' `DailyVerseParse` are each a wrapper that
  passes its own `/parse` screens and grading. The session rules (Try Again,
  Review Missed, which word is highlighted, scrolling, the highlight cleared on
  close) are tested once, in `InlineParseQuiz.test.tsx`. #204 (the GNT reader)
  mounts the same thing.

### Parse first in the reader

greek.tools' GNT reader has a **Parse first** toggle (#204): with it on, tapping
a verb opens a dialog that asks its parsing and lexical form before anything
shows them; the feedback is the reveal. hebrew.tools' counterpart is #191. The
flow is shared (`@tools/shared/parse-before-reveal`,
`components/ParseBeforeReveal`); the question, the grading and the feedback are
each app's own parse-drill screens.

- **The mode is per visit.** It starts off, is never stored and is not in the
  synced reader settings, so it is a toolbar toggle, not a panel switch, and
  the first render matches the server's.
- **A word is asked once a visit.** Answered or "Show me" (which counts as a
  miss), it opens the ordinary popup from then on. Closed unanswered, it asks
  again on the next tap.
- **Words that are not verbs open the popup as usual.**
- **Misses feed the app's parse drill in Today's Session**, not vocabulary
  review (Mitch's pick, Dec 2026): greek.tools ranks the drill's kinds of form
  by reader answers too. hebrew.tools' #191 should follow the same rule.

### The paradigm ladder

`@tools/shared/ladder` orders paradigm tables by difficulty and opens each
once the one below has been written cleanly (#186 on hebrew.tools, #199 on
greek.tools). An app supplies the rungs (one table each) and its own
grading; the module owns the unlock rule and `components/Ladder` draws it.

- **A clean write is a Full table, every form exactly right, no peek.** A
  pointing slip that lenient marking forgives is not clean: the rung asks for
  the table reproduced. Easy, Medium and Due still work on every rung and
  still schedule SRS cards; they just do not count toward the next rung.
  "Exactly right" is the app's to define, and each says so: hebrew.tools wants
  the pointing, greek.tools wants letters, breathings and iota subscripts always
  and accents only while the student's Accents switch is on.
- **Two clean writes of the rung directly below open a rung**, and a rung
  never closes again. Only the rung below counts, so a rung opened anyway and
  written cleanly opens the next one in the usual way.
- **A locked rung is visible and can be opened anyway**, through its own
  button rather than a tap on the card, so the override is deliberate.
- **Progress syncs when signed in**, stored per app by
  `createLadderProgress(key)`. It rides in the progress payload, one row per
  rung in `ladder_progress`, and merges by the larger count per rung, so a rung
  that opened on one device is open on all of them. Clean writes made on two
  devices between syncs are not added together (see `mergeLadderProgress`):
  the cost is at most one extra clean write, never a rung opened early.

### Today's Session

`@tools/shared/today` builds one daily session to a time budget of 20, 45 or
90 minutes (#184 on hebrew.tools, #197 on greek.tools). An app supplies
sections of candidates — each with a tier and a time estimate — and one drill;
the module decides what fits. Rules that are pedagogy rather than plumbing:

- **Due before weak before new, across every section.** A tier is offered to
  every section before the next tier is offered to any, and once a tier leaves
  something out for lack of room the lower tiers get nothing. A new card in a
  session that left a due card behind is how review piles grow.
- **Within a tier, sections share the time** by whichever has spent least, so
  a vocabulary backlog cannot starve the paradigms.
- **The drill is reserved first.** It is the part of the session that is not
  review.
- **The plan fits the budget; the clock holds it.** Estimates are estimates,
  so while the session runs `canStartNext` refuses the next item once the
  budget is used, or if the item would end more than 10% past it. A started
  item is always finished. The clock pauses while the tab is hidden.
- **An app may deal fewer tiers than the module offers.** Both apps' Today
  deal vocabulary that is **due only** (#224, and greek.tools from the start): no new words, no weak ones.
  Introducing words is `/flashcards`' job, and a review session that adds
  strangers piles up tomorrow's reviews. The module keeps `new` and `maxNew`
  because the forms section still uses them.
- **A weak item is practice, not a review.** It is not due, so answering it
  must not move its schedule forward. Each app enforces that in its own
  grading (hebrew.tools: weak forms with
  `practice`). greek.tools has no weak items at all: its only scheduled store is
  the vocabulary, and its mixed-review drill is the unscheduled practice.
- **Only an item's first answer counts in the summary**, as in the drills.

greek.tools differs from hebrew.tools in what it can draw from (see
`apps/greek-tools/CLAUDE.md`, "Today's Session"): there is no paradigm section
because its paradigm quiz schedules nothing, and parse history has no due date,
so it enters through the parse drill rather than the tiers. The drill rotation
is a `DRILL_PROVIDERS` map; the paradigm ladder (#199) joins by adding an entry.

The study streak (`@tools/shared/study-streak`) is separate from the Daily
verse streak and the flashcard streak, and it **syncs**, so it follows the
rules in "Streaks, study days, and sync merges": local dates, `streak` travels
with `lastSessionDate`, the later date wins, and the merge is symmetric. On the
server it is two columns on `study_stats` (`study_streak`,
`last_session_date`), written by both apps. greek.tools' `PUT /api/progress` is
a full replace of that row, so `putProgress` merges the incoming streak with the
stored one (`mergeStudyStreak`) before replacing it: a device that is behind
cannot overwrite a later session, and a client that predates the streak cannot
reset it.

### The attempt log syncs on its own

The attempt log (#196) syncs to a signed-in account on its own endpoint,
`/api/attempts`, not in the progress `PUT`. A full log is 5,000 attempts at
~130 bytes each, past both the `PUT`'s 512 KB body limit and the 64 KB a
keepalive request may carry, and a full replace would rewrite thousands of rows
on every tab switch. hebrew.tools does this today; greek.tools reuses the
shared parts when #200 needs them. The rules:

- **Every attempt has a random `id`**, and the merge is a union by it, oldest
  first, keeping the newest `MAX_ATTEMPTS` (`mergeAttempts`). Entries logged
  before ids existed get a stable `legacy-<at>-<n>` id on read and keep it once
  the log is next written. The server's `INSERT OR IGNORE` is the same union, so
  sending an attempt twice is harmless, and it prunes to the same window.
- **A push sends what was logged since a cursor; a pull sends exactly what the
  account lacks.** The cursor is this device's clock when the last accepted
  push began (`planAttemptPush`), so it errs toward sending twice. The two ways
  it can skip one (a clock set backwards, one check logging more than a batch)
  are repaired by the next pull, which diffs by id.
- **A keepalive push carries at most `KEEPALIVE_ATTEMPTS`**, and is started
  before the progress push is awaited: a page that is unloading may not run
  anything after an `await`. Each page load sends whatever is still owed
  (`drainOwedAttempts`), which covers a keepalive push whose answer no page
  was left to record, and a backlog past the cap.
- **`DELETE /api/progress` clears the log and the ladder too**, and resets the
  cursor, because a merge cannot express a deletion. The account reset keeps
  both locally and its push puts them back; "Start fresh" clears them locally
  (`clearLocalProgress`) so the next push has nothing to upload.

**Every migration is tested against data written before it.** The database is
live and shared by both apps, so `packages/db/src/migrations.test.ts` builds it
at the previous schema with `createTestDbAt('<previous>')` from
`@tools/db/test-utils`, fills every table for both languages, runs
`migrateRest()`, and checks that no existing row changed. A new migration adds
its own `describe` there. Both deploy workflows apply migrations *before* the
new code ships, so a migration must also leave the previous code working: add
columns with a constant default, never rename or drop in the same release.

### Drill modes answer Missed / Got it

Study All and Endless are drills: they never write the SRS schedule, so the
four SM-2 grades and their interval previews mean nothing there. Both apps
show `DrillButtons` in their place. The rules,
all from the memory research rather than taste:

- **A miss comes back 4–6 cards later, never next** (`requeueMissed`,
  `REQUEUE_GAP`). Recall after a gap is harder, and the harder correct recall
  is what strengthens memory (Pyc & Rawson 2009). The exact range is an
  engineering choice.
- **A pass ends only when every card has been got right once.** That is
  successive relearning to a criterion of one (Rawson & Dunlosky 2011).
  Dropping a card after one correct recall, or never re-asking a miss, both
  cost retention (Karpicke & Roediger 2008).
- **Only a card's first attempt in a round is scored** — session tally,
  accuracy, streak. The re-asks would otherwise inflate accuracy with answers
  the student was just shown.
- **The end of a session offers the missed words to SRS Review**, as new cards
  due today. It adds only words not already in the store and never touches a
  scheduled card's interval, ease or due date. A cram helps tomorrow's quiz and
  fades by the exam (Cepeda et al. 2006); this is the bridge to spacing.
  Endless reaches the summary through its "Finish session" button.
- **A typed answer never answers the card by itself.** On both apps, Check
  marks the spelling and reveals the card; the student then picks Missed / Got
  it (or a grade in SRS Review). A mistyped word they knew cold is still Got
  it, and a lucky match they could not have recalled is still Missed. On
  hebrew.tools the mark has two more tiers, a dagesh slip and a pointing slip
  (`checkHebrewAnswer`); they are information too, and leave every button live.

### Study options fold the settings

Both flashcard pages (and greek.tools' focus passage Vocab tab) fold the study
settings behind one `StudyOptions` button (#295): direction, Flip / Type, the
Part of speech and Verse switches, frequency and the filters. Measured before
it, the answer row sat 295–550px below the fold on a 390×664 phone and up to
196px below on a 1280×720 laptop. Decisions (Mitch, Dec 2026):

- **Only settings fold.** The deck rows (textbook, custom decks, chapters) come
  first and stay open, and the study mode tabs share the button's row. A deck
  is what you study; a setting is how.
- **The button says what is on**, so nothing set is hidden: "Greek → English ·
  Flip · Top 100 · 2 filters". A setting at its default and not worth naming
  (Part of speech off) is left out.
- **The panel is closed on every visit and its state is not stored.** It is
  presentation only: no storage, sync or `restartKey` change. Its contents mount
  only while open, so a test that reaches a setting calls `openStudyOptions()`.
- **The answer row scrolls into view on reveal** (`ScrollIntoView`), only when
  it is not already fully on screen; a tall textbook page still needs it.
- **Space and Enter belong to the flashcard keyboard unless the control was
  reached by keyboard.** `:focus-visible` cannot decide it (Chromium matches it
  on a clicked button after a key press), so the component records whether a
  pointer press preceded the focus. After a click on a switch, Space still
  flips the card; tabbing to the button, Enter opens it. Escape closes the
  panel and returns focus to the button.
- **Each app's `e2e/flashcards-answer-row.spec.ts`** asserts the whole answer
  row is in the viewport after reveal at both sizes, with a textbook deck too.

### The part-of-speech control

The control is `ToggleSwitch`, not a pill. Every filter on both flashcard pages
is a chip that fills with the accent when active, and both apps draw their Part
of Speech *filter* out of exactly those chips — a setting that stays put must not
look like one choice from a row of alternatives. It is a `role="switch"` with
`aria-checked` rather than a button with `aria-pressed`, because it is a state
and not a momentary action, and screen readers announce the two differently.

### The flashcard session engine

`useFlashcardSession<T>()` (`packages/shared/src/use-flashcard-session.ts`, #87)
is everything about a flashcard session that is not about a script. Each app
passes in what differs by language and keeps its own rendering:

| The hook owns | Each app owns |
|---|---|
| Dealing (`buildQueue`), the Endless reshuffle, the drill re-queue | How a card is drawn — direction, font, fields |
| SRS grading, drill answers, first-attempt scoring | Marking a typed answer (`checkAnswer`) |
| The SRS store and stats in memory, and saving them | Storage keys (`storage`: its own load/save functions) |
| Adding a drill's missed cards to SRS Review | Analytics event names (`onEvent` → `posthog.capture`) |
| Typed-answer state, and the keyboard | Decks, filters, and the `restartKey` built from them |

Things to know before changing it:

- **A session restarts on `restartKey` or `studyMode`, nothing else.** Not on
  a new `words` array, and not on an SRS write — the store is read through a
  ref. An app builds the key from the state that defines its deck, so it decides
  what counts as a different deck. hebrew.tools compares by value
  (`JSON.stringify`), so re-selecting the current chapter keeps the session.
  Its part-of-speech and root filters are in the key; Flip / Type and the
  card face are not. Its direction is in the key only through the words that
  direction cannot ask (see "Flashcards: typed answers, directions, filters"
  in `apps/hebrew-tools/CLAUDE.md`), so Hebrew → English and English → Hebrew
  share a session wherever both can ask the whole deck.
  greek.tools keys on the frequency band, the part-of-speech filter and the
  active custom deck's word list, sorted: renaming a deck, flipping direction
  or switching between Flip and Type keeps the session; editing a deck's words
  deals a new one.
- **`deck` and `queue` are different things.** `queue` holds a missed card's
  repeats; `deck` is the session's cards once each. An Endless round is
  reshuffled from `deck` — from `queue`, the repeats would compound round after
  round.
- **Every move to another card clears the per-card state**, round boundaries
  included: flipped, the typed answer and its mark. A boundary that skipped the
  reset showed the last card's "Not quite" on the next one.
- **The hook names no analytics events.** It emits typed `FlashcardSessionEvent`s
  and each app maps them to its own names, which PostHog dashboards depend on:
  `hebrew_flashcard_*` on hebrew.tools, `flashcard_*` on greek.tools.
- **The session rules are tested once, in `use-flashcard-session.test.ts`.** An
  app's `Flashcards.test.tsx` checks its wiring and what it draws, not the
  rules again. That includes options only one app uses (typed answers, the
  keyboard switch), so the hook's tests cover every option.
- **The hook has no reset, on purpose.** Erasing the SRS store is the account
  page's job (`ResetProgress`; see "A merge cannot express a deletion" below),
  behind a typed confirmation and with the server copy cleared too. A reset on
  a study screen sits one tap from a session, which is why it moved.

## Favicons

Each app ships `public/favicon.svg`, `favicon.ico` (16/32/48) and `apple-touch-icon.png` (180), all drawn from the same glyph (α, א) as a tile in the site's primary color (greek `#1D4ED8` blue, hebrew `#15803D` green) with the glyph in the accent `#F59E0B`, converted to a path. Two things went wrong before (Nov 2026):

- **A browser that skips the SVG `<link>` asks for `/favicon.ico` itself** (Safari, a cached tab, error pages). greek.tools still had Astro's starter `favicon.ico`, so its tab flipped to the Astro logo on some pages; hebrew.tools had none. Both layouts now declare all three icons, and `@tools/shared/test/favicons` (run by each app's `src/test/favicons.test.ts`) fails if a declared icon has no file or one of the three is not declared.
- **The old SVG was unfilled `<text>` in `font-family="serif"`**: black on transparent, so invisible in a dark tab, and drawn in whatever serif the machine had. Keep the glyph as a path and give it a background.

To regenerate the rasters from the SVG: `rsvg-convert -w 180 -h 180 favicon.svg -o apple-touch-icon.png`, and `magick` over 16/32/48 renders for the `.ico`.

## Streaks, study days, and sync merges

Three defects lived here at once (fixed Aug 2026). All three are easy to
reintroduce, so treat these as rules:

**Calendar dates are local, never UTC.** `todayStr` / `daysFromNow` /
`yesterdayStr` in `@tools/shared/srs` format from `getFullYear/getMonth/getDate`.
Using `toISOString().slice(0, 10)` moves the day boundary to 6pm for a CST user:
an evening session and the next morning's collapse into one study day, and card
`dueDate`s shift with it. Test helpers that build dates must use the same local
formatting, or the suite starts failing every evening west of UTC.

**Never gate a milestone on a running counter hitting a value exactly.** The
daily threshold check is `cardsToday >= STREAK_THRESHOLD && lastStreakDate !==
today`, not `cardsToday === STREAK_THRESHOLD`. A sync merge adopts the other
device's `cardsStudiedToday` wholesale, so the counter can step over the line
instead of landing on it — with `===` the day was then never credited, no matter
how many cards followed.

**Fields that describe each other move together in a merge.** `streak` travels
with `lastStreakDate`, and `cardsStudiedToday` travels with `lastStudyDate`.
Pick the winner by the *date*, not the number: two decayed streaks both read 0,
and a tie-break that falls through to the local side erases the server's anchor
whenever a user signs in on a fresh browser. `PUT /api/progress` is a full
replace with no server-side merge, so a bad client merge overwrites good data.

Merge rules must also be symmetric — `merge(a, b)` and `merge(b, a)` pick the
same winners — because both sides of a sync run the same function.

**A card's first SRS review is not counted in accuracy** (#246, Nov 2026).
Accuracy (`totalCorrect / totalReviewed`) is meant to show what a student
retains, and a first sight of a word says nothing about that. So
`recordReview(prev, correct, isNewCard)` leaves both totals alone when
`isNewCard` is true, pass or fail (skipping only the misses would bias the
figure upward). The review still counts toward `cardsStudiedToday` and the
streak, which measure effort, and still creates the card's schedule.
`useFlashcardSession`'s `review()` sets the flag from `!(k in srsStore)`, read
before the store is written, and only in SRS Review. **Drill answers always
count** (Study All, Endless): they never write the store, so every card would
look new there, and the decision on #246 was to keep counting them as before.
Stored totals were not rewritten; the old data cannot tell first reviews apart.
The totals sync and merge exactly as before; only what a future increment means
changed.

**A merge cannot express a deletion, so erasing goes through `DELETE`.** Every
merge here is a union: a card or deck missing on one side is read as "not seen
yet", never "removed". The old Flashcards "Reset SRS" in greek-tools cleared
localStorage only, and the next pull-and-merge ("Sync now", signing in) put
every card back. The reset now lives on each app's account page
(`src/components/ResetProgress.tsx` over `@tools/shared/components/ResetProgress`)
and calls `DELETE /api/progress` when signed in. Three things to know:

- **greek's `DELETE` is broader than the reset.** It also removes custom decks,
  focus passages and parse history (it was written for "Start fresh"), so the
  greek binding pushes this browser's copy straight back afterwards. hebrew's
  removes only cards, stats and `sync_state`, and its binding pushes back too,
  so the account keeps its stats. Both wrappers name it `clearServerSrs`.
- **It is per device.** Another device still holding the cards pushes them on
  its next session end, and the merge keeps them. The confirmation says so.
- **Deck deletion had the same gap on greek.tools, and no longer does.** It
  needed tombstones, not another `DELETE`. hebrew.tools did that first (#225);
  greek.tools adopted the shared module in #242 (see "Custom decks" below).

## Custom decks

A custom deck is a name and a set of SRS store keys, so it is a *selection* and
never owns progress: a word reviewed through a deck, a textbook chapter or the
whole vocabulary moves one card. Both apps have them (#225, and greek.tools on
the shared store since #242); the storage factory and the merge are in
`@tools/shared/custom-decks`, bound per app by a storage key
(`hebrew-tools-custom-decks-v1` in `apps/hebrew-tools/src/lib/custom-decks.ts`,
`greek-tools-custom-decks-v1` in `apps/greek-tools/src/data/customDecks.ts`).
hebrew.tools uses the shared `DeckBuilder`; greek.tools keeps its own builder,
which builds from a GNT book or passage with its corpus.

- **Deleting leaves a tombstone, on purpose.** The sync merge is a union, so a
  plain delete comes back from any device that still holds the deck. A delete
  therefore keeps the row with `deletedAt` set and no words, and the merge
  treats it as the newest edit. Decision (Nov 2026): tombstones, not "live with
  the gap" as greek.tools did before #242. The costs are small and named:
  - **Per deck, the later `updatedAt` wins, whole.** A rename on one device and
    a word added on another do not combine. A deck edited *after* its deletion
    elsewhere comes back; one edited before does not. A tie goes to the delete.
    The comparison is between two devices' clocks; a badly wrong clock can make
    a stale edit win, which costs one deck an older word list and no reviews.
  - **Tombstones are pruned after `TOMBSTONE_TTL_DAYS` (180)** (the rules now live in
    `@tools/shared/tombstones`, shared with focus passages), in the merge, on
    the server and on the client. A device offline for longer than that and still
    holding the deck brings it back.
  - **The tombstone rides in the payload** (`ProgressPayload.customDecks`), so
    `PUT /api/progress` is how a deck is deleted. This is the one thing PUT
    removes; cards still go only through `DELETE`.
- **Decks are not progress.** `DELETE /api/progress` (the account reset, "Start
  fresh") and `clearLocalProgress` leave them alone, and the reset's "keeps" list
  says so. `putProgress` merges decks against the `custom_decks` table itself,
  not against `getProgress()`, because that is null once `sync_state` is deleted
  and the decks must outlive it. greek.tools' `DELETE` still removes its decks
  (it was written for "Start fresh"), but its `PUT` now merges them against the
  table the same way instead of replacing them, so a push without a deck is a
  device that has not seen it, not a deletion.
- **`custom_decks` gained `updated_at` and `deleted_at` (migration 0005),**
  additive, constant defaults (`''` and null), so greek.tools' inserts, which
  name neither, keep working. An empty `updated_at` is read as `createdAt`.
  `migrations.test.ts` has a 0005 block; its 0003 and 0004 blocks now call
  `migrateRest('0003')` / `('0004')` so they keep testing their own migration,
  not every one after it.
- **The selection model is `DeckSelection` (`@tools/shared/deck-selection`) plus two shared helpers.**
  `deck: 'all' | 'custom' | <textbook>` with `customDeckId`, which
  `normalizeSelection` forces to null unless the deck is `'custom'`. A custom
  deck that no longer exists (deleted here or on another device) resolves to the
  whole vocabulary through `effectiveSelection`; **memoize its result**, because
  the fallback is a new object each call and `/write`'s queue depends on it (an
  unmemoized version looped the render until the worker ran out of memory).
  `wordsInDeck` returns words in vocabulary order, not the order they were added.
- **`restartKey` takes the id and the sorted words, never the name**
  (`deckRestartPart`). Renaming a deck keeps the session; editing its words
  deals a new one.
- **Today's Session ignores the picked deck.** Due cards are due whatever deck is
  open on `/flashcards`, and a deck that narrowed Today would leave a due card
  unseen. `/write` word mode does follow the deck, through `wordsForSelection`.
- **greek.tools stores its decks through the shared module (#242).**
  `data/customDecks.ts` binds `createCustomDeckStore` and keeps the old function
  names (`loadCustomDecks` is the live decks, `loadAllCustomDecks` what sync
  sends), `sync-merge.ts` re-exports the shared merge, and `progress-store.ts`
  reads and writes rows through `deckFromRow`/`rowFromDeck`. Decks stored before
  it (no `updatedAt`) still load; `customDecks.test.ts` pins that. Two
  differences from before: a deck's words are kept sorted, and a deck's
  `createdAt` must be a real date (every deck greek.tools ever wrote has one).
  Its custom decks are still picked with session state (`activeDeckId`), not
  through `DeckSelection`.
- **The builder lists at most 150 matches at once** (`VISIBLE_WORDS`); the search
  box narrows them. It saves through the store and reports a failed write
  instead of looking saved.

## Decks built from the text

A deck built from a book or a passage of the Greek New Testament or the Hebrew
Bible records where it came from (`CustomDeck.source`, a `PassageRange`; a whole
book is its full range). Two features read it, built once in `packages/shared`:
studying the deck a chapter at a time (#270) and a verse from it on reveal (#267).

| Module | What it does |
|---|---|
| `@tools/shared/deck-source` | `buildDeckSourceIndex(book, range, keysOf)`: every card's occurrences in the range, and the chapters they fall in |
| `@tools/shared/use-deck-source` | Loads and indexes the text when a sourced deck is picked |
| `@tools/shared/use-sourced-deck` | The `/flashcards` wiring both apps share |
| `@tools/shared/components/SourceVerse` | The verse on reveal |

Each app supplies `load(bookCode)`: its `fetchBook` and a `keysOf` saying which
cards a word of the text is an occurrence of. greek.tools: the MorphGNT lemma,
normalized, when the vocabulary has it (`lib/book-deck.ts`). hebrew.tools: every
card of the word's lexeme through the focus-passage join (`courseKeysOf` in
`lib/focus-passages.ts`, loaded by `lib/book-deck.ts`), so a chapter's words agree
with what Focus Passages lists for those verses, the 28 entries with no Strong's
number are found through the lemma index, and a homograph with no owner is left
out rather than guessed.

Decisions (Mitch, Nov 2026, on #270; they answer #267's questions 3 and 7 too):

- **A word is in every chapter it occurs in, as one card.** A chapter is a
  filter over the deck's words, never a copy, so studying πίστις under chapter 4
  moves the same schedule as under chapter 1 or the whole deck. Both apps'
  `Flashcards.source.test.tsx` pin it.
- **Any set of chapters**, through the textbook `ChapterPicker` as it is.
- **Decks built before this have no source and get no picker or verse.** Nothing
  is guessed from a deck's name. Rebuilding the deck records one: greek.tools'
  builder from a book or passage, hebrew.tools' "From a book" or a focus
  passage's "Study these words" (which updates its deck and adds the range).
- **The chosen chapters are remembered per deck, on that browser**
  (`createDeckChapterMemory`: `greek-tools-deck-chapters-v1`,
  `hebrew-tools-deck-chapters-v1`). Never synced, like the textbook selection.
- **hebrew.tools builds a deck from a whole book** through the shared
  `DeckBuilder`'s `fromBook` option.

For #267, the issue's proposed defaults were taken: the count and first
occurrence are within the deck's own range ("1 of 3 in Galatians 2:11–21");
every inflected form of the lemma counts; past `COMMON_WORD_THRESHOLD` (50)
occurrences the verse starts folded behind "Show a verse"; no English
translation; and a "Verse" switch beside "Part of speech" (`showVerse` in
`@tools/shared/flashcard-settings`, on by default, local, shown only while a
sourced deck is picked).

Things to know before changing it:

- **Nothing per word is stored.** A book deck can hold a thousand words, and a
  chapter list per word would ride in every `PUT /api/progress`. The text does
  not change, so deriving it is free of drift.
- **A stale client cannot strip a source.** A page loaded before this shipped
  parses a deck, drops the field it does not know, and pushes the deck back.
  `mergeCustomDecks` therefore lets a live deck with no source take the other
  side's (the later edit's, when both have one). A tombstone carries none.
- **`source` is a nullable JSON column on `custom_decks` (migration 0007).** It
  has a block in `migrations.test.ts`; the 0006 block now calls
  `migrateRest('0006')`. Both apps chunk deck inserts at 11 rows (9 columns).
- **Chosen chapters wait for the text.** While the book loads, a deck with
  chapters chosen deals nothing and says "Loading the chapters…" rather than
  dealing the whole deck and taking it back. A book that fails to load leaves
  the deck studying whole, with no picker and no verse.
- **The verse is part of the answer.** It renders only once revealed, keyed by
  card so the next card starts on its first occurrence, and stepping through it
  grades, schedules and logs nothing.
- **Today's Session ignores all of it**, as it ignores any picked deck.
- **Hydration:** the picker and the verse wait on a fetched book, so neither is
  in a first render. Both apps' `hydration.test.tsx` seed a sourced deck with
  chapters chosen.

## Textbook chapter decks

Both apps let a student study the chapter their course is on. What is shared
(#228) is everything that does not name a book or a language:

| Module | What it holds |
|---|---|
| `@tools/shared/textbooks` | `createTextbookQueries({ words, getRefs, categoryIds })` (`wordsInChapters`, `chapterStats`, `categoryCounts` and the rest) and `describeChapters` |
| `@tools/shared/deck-selection` | `createDeckSelection({ storageKey, textbookIds, categoryIds, defaultCategories })`, `effectiveSelection`, `selectedTextbook` |
| `@tools/shared/components/ChapterPicker` | The collapsed summary button and the chapter grid |

Each app keeps its textbook list, its chapter data and its bindings
(`src/data/textbooks.ts`, `src/lib/deck-selection.ts`). Things to know:

- **`getRefs` is the seam between two data shapes.** hebrew.tools carries a
  `chapters` tag on each word, written by its vocabulary generator. greek.tools'
  vocabulary is generated from MorphGNT and Dodson and knows nothing of
  textbooks, so its tags are looked up from a lemma-to-chapter map
  (`chaptersOf`). The queries do not care which.
- **A ref carries a category** because hebrew's textbook prints several lists a
  chapter. A book with one list a chapter has one category (greek's is
  `'vocabulary'`), and its app draws no category chips.
- **An empty chapter list is the whole book; an empty category list is
  nothing.** `normalizeSelection` never returns an empty category list, so the
  second cannot happen by accident.
- **The textbook list is data in each app.** `TEXTBOOK_IDS` drives the chips,
  the stored selection and the tests. Adding a book is a data change. A stored
  deck id that is no longer in the list reads as the whole vocabulary.
- **Never rename a textbook id.** It is stored in the student's selection.
- **`shortTitle` is what the student reads** on the chip and the picker's
  header, so it must tell a book from every other in that app's list. Where two
  books share their authors (greek.tools' beginning and intermediate grammars),
  it is a short form of the title, not the authors' names.
- **Only facts come from a textbook.** Which headword a chapter assigns is a
  fact. A book's glosses, cognate notes, mnemonics, tables and prose are not
  copied into this repository, and neither is the source document. hebrew.tools
  takes its gloss wording from the course handout by a decision recorded in its
  own CLAUDE.md; greek.tools takes its glosses from its existing lexicon data,
  apart from three hand-kept entries approved one by one (its CLAUDE.md).
- **`ChapterPicker` is inline-styled with the accent passed in**, like every
  shared React component. Its grid is `auto-fill` columns of at least 2.75rem,
  so a cell is a finger wide at any width.
- **Today's Session ignores the textbook**, as it ignores a custom deck: due is
  due.

## Focus passages

A focus passage is a book and a verse range the student chose and named
(`Genesis 1:1–5`, "Creation"). hebrew.tools has them (#226): `/focus` lists and
makes them, `/focus/<id>` is a hub with Reading, Vocabulary and Progress tabs.
Like a custom deck a passage is a *selection* and owns no progress: its
vocabulary is the course words whose lexeme occurs in the verses, and "how well
do I know it" is read from the SRS store each time. The shape, the storage
factory, the merge, the range arithmetic and the picker are in
`@tools/shared/focus-passages` and `@tools/shared/components/PassagePicker`; the
Hebrew part (reading a passage against the vocabulary) is
`apps/hebrew-tools/src/lib/focus-passages.ts`, bound to
`hebrew-tools-focus-passages-v1`.

- **Deletion is a tombstone, by the same rules as decks.** Decision (Nov 2026):
  decks and passages share one implementation, `@tools/shared/tombstones`
  (`mergeTombstoned`, `pruneTombstones`, `TOMBSTONE_TTL_DAYS`), which
  `mergeCustomDecks` and `mergeFocusPassages` delegate to, so the two lists
  cannot drift apart. Per passage the later `updatedAt` wins, whole; a delete is
  the newest edit; a tie goes to the delete; tombstones are pruned after 180
  days. A tombstone drops the label and keeps the range, so it is still a valid
  row. The tombstone rides in `ProgressPayload.focusPassages`.
- **Passages are not progress.** `DELETE /api/progress`, `clearLocalProgress`
  and the account reset leave them alone and the reset's "keeps" list says so;
  `putProgress` merges them against the `focus_passages` table itself, as it
  does decks, because `getProgress()` is null once `sync_state` is deleted.
- **`focus_passages` is now per language (migration 0006), and greek.tools had
  to change with it.** The table had no `language` column and was keyed
  `(user_id, id)`; greek's sync read and deleted `WHERE user_id = ?` alone, so a
  hebrew row would have been shown to greek.tools and then erased by its next
  push. The migration adds `language` (default `'greek'`, which every existing
  row is), `updated_at` (default `''`) and `deleted_at` (null), all additive, so
  the previous code keeps working while the deploy migrates first. greek's reads
  and deletes now carry `language = 'greek'` (`progress-store.test.ts` pins that
  a hebrew row survives its push, its "Start fresh" and is never returned). The
  key stays `(user_id, id)`: SQLite cannot change a primary key without
  rebuilding the table, and ids do not collide (greek's are 8 random characters,
  hebrew's are UUIDs). A new migration block in `migrations.test.ts` covers it.
- **The vocabulary join is the reader's, plus one fallback.** A passage word's
  `lemma` meets a vocabulary entry's `strong` through `lemmaBase`, exactly as
  the reader's "studied" underline does (see `studied.ts`). 28 vocabulary entries
  carry no `strong` (curated chapter-1 words: אֶרֶץ, מֶלֶךְ, דָּבָר ...), and a
  passage that skipped them would call "earth" a word the course lacks, so they
  are matched by pointed form against the lemma index, to the lexeme that owns
  at least 90% of the occurrences among the lexemes written that way (מֶלֶךְ is
  4428, not the three namesakes). A true homograph (אַף "also" and "nose") has no
  such owner and stays outside rather than being guessed. The reader's underline
  still has the gap; closing it there is a follow-up.
- **One card per lexeme in the deck.** The vocabulary lists some lexemes twice
  (וַיֹּאמֶר beside אָמַר). The deck holds the entry OSHB gave a frequency (the
  lexical one); progress counts a lexeme known if *any* of its cards has been
  answered correctly, as the reader's underline does.
- **"Study these words" saves a custom deck.** `passage-deck.ts` creates (or
  updates, by its name) a deck called `Passage: <title>` holding the SRS keys,
  picks it as the flashcards' selection and opens `/flashcards`. So there is no
  second selection model or deck type: the passage's deck syncs, renames and
  deletes like any other, and reviewing through it moves the same cards. It is a
  snapshot, not a rule. Today's Session ignores the pick, as for any deck.
- **Words outside the course are listed, not carded.** Lexemes with no
  vocabulary entry (mostly names, rarer words and the direct-object marker) are
  shown with the lemma index's Hebrew and BDB gloss, so the passage reads, but
  there is no card to put in a deck. The eight inseparable-prefix codes are
  skipped: they are not lexemes.
- **The lemma index may fail; the book may not.** `usePassageData` fetches the
  book and `lemmas.json` when a passage is opened and never on page load. Without
  the index a passage still reads and previews; it only finds fewer course words.
- **The first render matches the server's.** `/focus` reads storage through
  `useStoredState` and holds back its empty state until `loaded`;
  `/focus/<id>` is server-rendered (`prerender = false`) and renders "Loading…"
  until storage is read, then everything else. The hub and the list have cases
  in `hydration.test.tsx`.
- **Parsing is not here.** The hub says so in one line; #82 plugs a tab in.
  #195 (curated passage tags) is separate and keeps its own data: a focus
  passage is `{ id, book, startChapter, startVerse, endChapter, endVerse, label?,
  createdAt, updatedAt?, deletedAt? }` and has no concept tags.
- **greek.tools has not adopted this yet.** It keeps `data/focusPassages.ts`,
  its own `mergeFocusPassages` (union, later `createdAt`, no tombstones) and its
  own picker (`CrossChapterSelector`), and a passage deleted there can come back
  from another device just as a deck can. `focusPassages.test.ts` pins that its
  rows (no `updatedAt`, 8-character ids, empty labels) parse and merge under the
  shared rules. Adopting the module gives greek tombstones, `PassagePicker` and
  the shared maturity bands; its parse history keeps its own table and merge,
  and a tombstoned passage there should still drop its history, as
  `deletePassage` does today. Left as a follow-up.

## Reader settings

Both readers (greek.tools' GNT reader, hebrew.tools' Hebrew Bible reader) have
one "Reader settings" button in the toolbar (#290). Its panel holds the text
text switches (Studied words and Gloss line on both, and Cantillation on
hebrew.tools, which Greek has no counterpart for) and three switches for what a
tapped word's popup shows: Parsing, Gloss and Frequency, all on by default. The
popup still opens on tap only. `/daily` and the focus passage readers read the
same settings.

- **The two panels match wherever the feature exists in both.** Greek's
  studied-word underline had no switch before #290 and was always drawn; it is
  on by default, as hebrew's always was. A switch on one panel only should be
  one that names a feature the other app does not have.

- **One object per app, synced, the later edit wins whole.** The settings are
  stored under one key (`hebrew-tools-reader-prefs`, the key hebrew's three
  pills always used; `greek-tools-reader-settings-v1`) and ride in
  `PUT /api/progress` as `readerSettings`. Every flip stamps `updatedAt`, and
  `mergeReaderSettings` takes the stamped, later side. A copy with no stamp (an
  untouched browser, or hebrew choices saved before #290) is never sent
  (`syncableReaderSettings`), so it cannot overwrite an account's choice and
  stays on its browser until the student next flips a switch.
- **One row per user and app in `reader_settings` (migration 0008)**, the
  whole object as JSON. Both apps' `putProgress` merge against the row itself,
  as decks do, and write it only when there is something to keep. They are not
  progress: `DELETE /api/progress`, the account reset and "Start fresh" leave
  them, and both reset "keeps" lists say so. `getProgress` returns them only
  with a sync record, so an account that has been reset gets them back on the
  reset's own push.
- **The "moved here" tip is a notice, and notices merge on their own.** A
  returning reader (one whose browser had opened the reader or saved a reader
  setting before the panel shipped) sees a callout under the button. It counts
  as seen when they open the panel, press its ✕, or on the third visit it is
  shown (`NOTICE_SHOWS`). Whether a browser is returning is decided once, on
  its first visit after the panel shipped, and recorded per browser under
  `<key>-notice-<id>`, so a student who never saw the old toolbar is never
  shown it. Seen is stored in `notices`, which syncs: marking one does not stamp
  `updatedAt`, and the merge keeps a notice seen on either side, the earlier
  time where both saw it. So dismissing the tip on a phone neither shows it on
  the laptop again nor rolls back a switch flipped there.

## Hydration: the first render matches the server's

Both apps prerender every page, and the server has no `localStorage`. An island
whose first render shows anything read from storage draws the defaults on the
server and the student's data in the browser. React then throws #418 on a text
difference, or, for an attribute-only difference (`className`, `aria-checked`),
keeps the server's attribute with no error at all. The full account, and the
four components it caught after `/account`, is ADR 006
(`apps/greek-tools/docs/adr/006-hydration-client-only-state.md`), which governs
both apps.

- **State seeded from storage goes through `useStoredState`** from
  `@tools/shared/use-stored-state`. It hands back the fallback during
  hydration and the stored value before first paint.
- **Pass it `save`; do not save in an effect.** An effect that saves on change
  runs on mount with the fallback and overwrites what the student stored.
- **Hold back an empty state until `loaded`.** "No focus passages yet" is wrong
  for a student who has some.
- **A read during render is fine when the first render does not show it.**
  Both Flashcards pages read the SRS store in an initializer and deal in an
  effect, so their first render is the empty state on both sides. Do not move
  those reads into an effect: the deal would run against an empty store.
- **The test decides, not a grep.** Each app's `src/test/hydration.test.tsx`
  hydrates every `client:load` island over its server HTML with a returning
  student's data, and fails when a page gains an island it does not list. A new
  island needs a case there. A new stored value needs seeding there, or the
  test cannot see it differ.

## PR screenshots are captured in CI

A session never runs the capture. It writes a shot list into the PR body as a
` ```shots ` fenced block, and the `capture` job in
`.github/workflows/pr-screenshots.yml` runs `pnpm shots pr <N>`: "before" from
the base branch, "after" from the PR, both viewports, pushed to
`assets/pr-<N>`, and the table written into the body between
`<!-- shots:start -->` and `<!-- shots:end -->`.

This replaced a Haiku `screenshotter` agent (Nov 2026). Measured over the
transcripts, screenshot turns were about 6% of a session's cost and up to 16%,
and the agent ran once in some ten PRs: subagents cannot start subagents, so
every feature agent in an orchestrated run captured on Opus or Sonnet itself,
and main sessions skipped the agent. The cost was never the image tokens; it
was 10–25 turns at a large context — seeding storage, retrying `expect`,
publishing, pasting the table. In CI none of that is a model turn.

The session (or a feature subagent) owns the one judgement call:

- **The shot list.** Routes, state, and for each shot an `expect` text that only
  appears in that state — "Again" proves a flashcard is revealed, "Flashcards"
  does not. The format is in `packages/dev-tasks/README.md`. Wrap the block in
  `<details><summary>Shot list</summary> … </details>` so reviewers see the
  table, not the JSON.
- **`"before": false`** on a list whose pages are new, where a before capture
  would be refused for a 404.
- **One block per app** when a change touches `packages/shared`. Shot names
  must be unique across blocks; their PNGs share one branch.

Then:

- **Read the result with `gh pr view <N> --json body`** once the `capture` job
  finishes. On failure the section holds the script's error ("`expect` text not
  visible", a missed selector), and the fix is the list or the page. Pushing or
  editing the list re-runs it. An edit that changes neither the commit nor the
  list (a typo in the description) does not capture again.
- **The reviewer looks at the images on the PR.** Download one with `curl`
  only when `expect` cannot tell two states apart.
- `pnpm shots capture` still works locally for iterating on a list before
  pushing it, and `pnpm shots pr <N>` runs the CI path from a laptop with a
  logged-in `gh`.

### Checks are delegated to Haiku

The `checker` agent in `.claude/agents/` runs `pnpm checks` (the corpus gate,
the `--check` scripts, `check:verses`, `check:pins`, or a full CI-equivalent
run with `pnpm checks ci`). **Use the agent; do not run these in the main
session.** It returns the report verbatim and fixes nothing: a failure in a
`--check` script usually means regenerating a committed file, which is a change
to review, not one for a small model to make. Every easy-to-forget step (`CI=1`
on the corpus gate, building the corpus first) is in the script, not the
agent's instructions; when a check gains a step, add it to the script.

## Pull requests

### Screenshots are required for any UI-affecting change

**This is enforced by CI, not by this paragraph.** The `screenshots` job in
`.github/workflows/pr-screenshots.yml` (rule in
`packages/dev-tasks/src/pr-evidence.ts`) fails a PR that changes components,
pages, layouts, styles, `.astro` or `.css` files unless its body links PNGs from
that PR's `assets/pr-<N>` branch covering both mobile and desktop. Waive it with
the `no-screenshots-needed` label or a `Screenshots: N/A - <reason>` line. It
runs after `capture`, so a ` ```shots ` block in the body satisfies it with no
further step. The check only advises until it is a *required* status check in
the repo ruleset; and it proves images exist, not that they show the right
state, which is what a good `expect` is for.

If a change alters what the app looks like, **put a shot list in the PR body**. This applies to layout, styling, component markup, new or changed pages, and anything responsive. It does not apply to pure logic, data, or build changes.

What to capture:

- **Both viewports** when the change touches responsive behaviour — mobile (390px) and desktop (1280px). A change that only shows up at one breakpoint still needs the other, to prove nothing regressed there.
- **Before and after**, when changing something that already existed. The "before" is the point — a lone "after" shot doesn't show what moved.
- **Both apps**, when the change touches `packages/shared`. It ships to greek.tools and hebrew.tools at once.

The script handles the points below; they are here so the reasons stay written down.

- **Hide the Astro dev toolbar**, or it floats over the bottom of every shot.
- **Never reuse, or kill, the dev server on port 4321.** Both apps default to it, so a stale server from the other app will silently serve the wrong site — and the server on it is often one you are using from another worktree. `pnpm shots` starts its own server on a spare port and checks every page title names the right app.
- **Check that the webfont actually loaded before trusting a shot of Hebrew or Greek.** If the browser cannot reach Google Fonts the page renders in a system fallback, which looks plausible in a thumbnail and is not what the app ships. `pnpm shots` refuses to capture when the page shows the script and its face never loaded.
- **The images live on an orphan `assets/pr-<N>` branch**, referenced by `raw.githubusercontent.com` URL, because GitHub's image upload has no API. That keeps binaries out of `main`'s history. The branch is built in a throwaway `git init`, never in the working tree: `git checkout --orphan` + `git clean -fdx` in the repo deletes ignored files (`.dev.vars`, `.wrangler/`, `public/data/`) and `.claude/`, unrecoverably.
- **A fresh `git init` has no identity of its own.** It reads only global config, so `pnpm shots` passes the repo's name and email with `-c` (`identityArgs` in `packages/dev-tasks/src/git.ts`); in CI the workflow sets a global bot identity and `gh auth setup-git` for the push. The same applies to any script that commits outside the working tree.

## Cloudflare Workers deployment

Each app deploys to its own Worker. CI runs `wrangler deploy` from each app's directory after a successful build — no dashboard configuration needed.

Secrets required in GitHub repo settings:
- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`
- `BETTER_AUTH_SECRET`
- `PUBLIC_POSTHOG_KEY` and `PUBLIC_POSTHOG_HOST` (see "Analytics ingest host" below — the host is a first-party proxy, not a PostHog domain)
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` — optional; Sign in with Apple stays off until all four are set (see "Sign in with Apple" below)
- `CLAUDE_CODE_OAUTH_TOKEN` (for `@claude` automation)

## Sign in with Apple

Both apps offer Apple beside Google (Better Auth's `apple` provider). The setup
in Apple's portal, and the four secrets, are in `docs/apple-sign-in-setup.md`.
Things to know before changing it:

- **Apple is off until all four `APPLE_*` values are set.** `readAppleConfig`
  returns null otherwise; the sign-in page draws no button and `createAuth`
  registers no provider. That is what let the code merge before the portal setup.
- **The client secret is a JWT we sign, not a stored value.** Apple caps one at
  six months; `getAppleClientSecret` signs a 30-day one per Worker isolate and
  renews it with a day to spare, so there is no expiry to remember. A key that
  will not import is logged and leaves Apple off, never Google.
- **Only the auth route signs it.** The middleware's session check builds its
  auth instance without Apple, so ordinary page loads never pay for it.
- **`https://appleid.apple.com` is a trusted origin only while Apple is on.**
  Apple returns by cross-site form POST, which Better Auth's origin check would
  otherwise refuse whenever the browser sends a cookie. Vitest skips that check,
  so `auth.test.ts` asserts the list rather than the refusal.
- **Astro's `security.checkOrigin` is off in both apps, and the middleware
  does its job.** Apple's form POST to `/api/auth/callback/apple` is
  cross-site, and Astro's check refuses every cross-site form POST with no way
  to exempt a route: the first production Apple sign-in ended on a bare "Cross-site POST form
  submissions are forbidden" page (Nov 2026), which Better Auth never saw. Each
  app's `middleware.ts` now calls `crossSiteRefusal` (`@tools/shared/origin-check`)
  before anything else: Astro's rule, unchanged, except for the exact paths in
  `CROSS_SITE_POST_PATHS`. Turning the config off without the middleware call
  would drop CSRF protection from every route; each app's `middleware.test.ts`
  pins both halves. Unit tests never saw this because they call the route
  handler directly, below Astro's pipeline. Another provider that returns by
  form POST needs its callback added to that list.
- **Apple sends the name once**, on a person's first Apple sign-in, and may send
  a private relay address. We send no email, so the relay needs no setup; but a
  relay address never matches a Google email, so it makes a second account.

## Analytics ingest host

`PUBLIC_POSTHOG_HOST` must be the first-party reverse proxy, `https://t.greek.tools`, **not** `https://us.posthog.com` or `https://us.i.posthog.com`. PostHog's own domains are on every common blocklist; a first-party subdomain is not. Both values are GitHub secrets read by the build step in each workflow.

This was learned the expensive way. The Jun 10, 2026 monorepo cutover (`251af0c`) set the secret to `https://us.posthog.com`. Events still arrived, so nothing failed, but ad-blocked visitors vanished: daily users fell from ~25 to ~3 within two days and stayed there until October. Data from Jun 11 onward undercounts and cannot be backfilled. Full account: `apps/greek-tools/docs/adr/007-posthog-first-party-ingest-host.md`.

Things to know:

- **The build enforces it.** `posthogHostGuard(process.env)` in each app's `astro.config.mjs` (from `@tools/shared/posthog-host-integration`) fails `astro build` when `PUBLIC_POSTHOG_KEY` is set and the host is empty, not `https`, or on `posthog.com`. No key means analytics is off and nothing is checked; `dev` and `preview` are never checked.
- **`POSTHOG_ALLOW_DIRECT_HOST=1` is the only override**, and is meant to be deliberate. Do not set it to get a red build green.
- **The guard checks the host's shape and the CSP, not reachability.** A dead proxy passes. After changing the secret, confirm in PostHog that new events carry `$lib_custom_api_host = https://t.greek.tools`; a return to `none` on `$pageview` is this regression again.
- **It reads `process.env`**, which is what CI supplies. A host that exists only in a local `.env` is not seen.
- **The CSP must allow the host too, and the build checks it.** Each app's `public/_headers` sets `script-src` and `connect-src`; `posthogHostGuard(process.env, { headers })` fails the build if the host is not allowed there. hebrew.tools' policy allowed only a never-created `t.hebrew.tools`, so **no hebrew.tools study event was ever recorded** until this was fixed. Each app also has `src/test/csp-posthog.test.ts` reading its real `_headers`.
- **`_headers` covers static pages only.** Server-rendered routes (`/account/*`) never get the CSP, so their analytics can look healthy while every static page is blocked. When verifying analytics, check a static path such as `/flashcards`, not just `/account`.
- **hebrew.tools shares both secrets**, so it sends to `t.greek.tools` (cross-site for it); that works because its CSP lists the origin. A dedicated `t.hebrew.tools` proxy with per-app secrets is tracked in issue #169, and the CSP already allows that origin.
- **The root cause pattern:** a config value with many valid-looking representations, where the wrong one degrades silently instead of failing. Validate such values at build time, where the failure is loud, rather than trusting a runtime fallback.

## CI

GitHub Actions workflows in `.github/workflows/`:

- `greek-tools.yml` — triggered by changes to `apps/greek-tools/**` or `packages/shared/**`
- `hebrew-tools.yml` — triggered by changes to `apps/hebrew-tools/**` or `packages/shared/**`
- `claude.yml` — triggers Claude Code on issues/PRs that mention `@claude`

Changing `packages/shared` triggers both app workflows.

**`packages/shared` runs with coverage in CI** (`test:coverage`), so its 90%
threshold is a gate. The same switch makes every test there run instrumented on
a shared runner, which is the slowest that code ever runs: about 10× a laptop
for V8 coverage, and about 5× again for the runner. A wall-clock budget in a test
must hold under both. The one such test (`ink/score/geom.test.ts`, "without a
per-attempt search") failed its old 25ms budget at 33ms on the first CI run with
coverage, while the same run on the other app's workflow passed — a timing
budget sized from a laptop fails intermittently, not every time. Size a budget
below the regression it exists to catch, not above the figure you measured.

Both workflows run `pnpm lint` before the tests. It is the same command in both
because the lint gate is repo-wide, not per app — running it twice is cheap and
it means the gate fires whichever workflow a change happens to trigger.

### The Hebrew corpus gate

`hebrew-tools.yml` runs `pnpm --filter hebrew-tools build:data` before the
tests. That step exists for the tests, not for the build: it fetches the
Westminster Leningrad Codex so the data tests can look every hand-entered Hebrew
form up in the text — the verb paradigms, and the noun, article and preposition
forms on `/grammar`. A form that is off by one vowel does not occur, and the
pull request fails.

Things to know before changing it:

- **Without the step the checks skip; they do not fail.** The corpus is
  gitignored, and each check is wrapped in `describe.skipIf(!hasCorpus)` so a
  fresh local checkout can still run the suite. `apps/hebrew-tools/src/test/
  corpus.test.ts` is the counterweight: it fails whenever `CI` is set and the
  corpus is absent, so removing the step breaks the build instead of silently
  switching the gate off.
- **The corpus tracks `morphhb` master**, so an upstream correction to a word
  can fail a pull request that touched nothing related. Fix it at the form —
  list it in that test file's `UNATTESTED`, or choose an example the text does
  use — rather than dropping the step.
- **There is no cache, on purpose.** A cold fetch takes a couple of seconds, and
  a cache would only delay the moment upstream drift shows up.
- **greek-tools has no equivalent.** Nothing compares `grammar.ts` to MorphGNT,
  in CI or locally; its workflow builds the corpus only in the deploy job.

To run the gate locally: `pnpm checks data` (or the `checker` agent). It builds
the corpus, then runs the tests with `CI=1` so a missing corpus fails rather
than skips, plus the `--check` scripts. By hand it is
`pnpm --filter hebrew-tools build:data`, then the tests.
Details of what is checked and why are in `apps/hebrew-tools/CLAUDE.md` under
"The corpus gate".

## Linting

One Biome config governs the whole monorepo. `biome.json` at the root is the
`"root": true` config and holds every rule; each workspace package has a
three-line `biome.json` that is `"root": false` plus `"extends": "//"`, so
running Biome from inside a package — an editor, a `lint-staged` task with its
cwd in an app — resolves the same rules the root run uses. `pnpm lint` and
`pnpm lint:fix` at the root are the entry points.

Things to know before changing it:

- **Path scoping lives in the root config only.** A nested config's
  `files.includes` is *not* honoured during a root run — Biome discovers files
  against the root's patterns and uses the nested config for rules. Putting
  per-app excludes in the nested files silently checks everything.
- **`includes` patterns need a `**` prefix to match a nested path.**
  `!apps/*/src/styles` matched nothing; `!**/src/styles` matched. Every negation
  in the root config is written that way, and adding one without it will look
  like it worked while the files stay in the sweep.
- **Generated files that are committed must be excluded, or a `--check` script
  starts failing.** `apps/hebrew-tools/scripts/build-vocabulary.mjs --check` and
  `extract-morph-codes.mjs --check` compare their output to the committed file
  byte for byte, so a formatter pass over `src/data/vocabulary-garrett.ts` or
  `src/lib/morph-codes.json` makes them stale against a generator that would
  never produce that text. Same reasoning for `scripts/data/*.json` (scanned
  handout input), `packages/db/migrations` (drizzle snapshots), and
  `apps/greek-tools/src/data/vocabulary.ts` (rewritten on every build).
- **Warnings do not fail the build, by design.** `biome check` exits 0 with
  warnings and 1 on errors. The ~210 outstanding warnings — `noExplicitAny`,
  the a11y set, `useExhaustiveDependencies` — each need a real code change and a
  real review; promoting them is its own PR, not a formatting sweep.

### The pre-commit hook

`simple-git-hooks` installs a `pre-commit` hook that runs `pnpm lint-staged`
from the **workspace root**, so both the hook config and the `lint-staged`
config must live in the root `package.json`. They previously sat in
`apps/greek-tools/package.json`: lint-staged found the config, but ran the task
with `cwd` at the repo root, where `biome` was not on `PATH`. Every commit
failed to spawn it with `ENOENT` and rolled itself back, which is why the repo
accumulated drift that no one saw.

Biome now lives at the root, so the task is a plain `biome check --write` over
one basename glob and covers every package:

```
"*.{ts,tsx,js,jsx,mjs,cjs,json,jsonc,css}":
  "biome check --write --no-errors-on-unmatched"
```

Two things this depends on:

- **The glob deliberately has no leading path.** A lint-staged pattern without a
  slash matches on basename, so one entry covers all four packages, and the
  files Biome should skip are skipped by `files.includes` in the root config
  rather than by a second list here that could drift out of sync with it.
- **The extension list tracks CI, not habit.** `pnpm lint` checks JSON and CSS
  too; a hook that only covered `ts,tsx,js,mjs` would wave through a staged
  JSON formatting error that then fails the build.

Formatting fixes are applied and re-staged automatically; error-severity lint
rules block the commit. Biome's *warning* severity does not — `noExplicitAny` is
a warning here, so it will not stop anything.

`pnpm` settings (`onlyBuiltDependencies`) are also root-only; pnpm warns on
every command if that field appears in an app's `package.json`.

## Greek-tools app notes

The production build runs two data scripts before `astro build`:
- `scripts/build-morphgnt.mjs` — fetches MorphGNT from GitHub, outputs per-book JSON to `public/data/morphgnt/`
- `scripts/build-vocabulary.mjs` — builds vocabulary data

These are skipped in dev. Run `pnpm build:data` to regenerate without a full build.

## Hebrew-tools app notes

See `apps/hebrew-tools/ROADMAP.md` for the full feature roadmap.

The production build runs the OSHB data pipeline before `astro build`:
- `scripts/build-morphhb.mjs` — fetches the Westminster Leningrad Codex and the
  OSHB Hebrew Lexicon (Strong's and BDB), outputs per-book JSON, a book index, a
  lemma index and BDB's glosses (`glosses.json`) to `public/data/morphhb/`

Skipped in dev if the data is already present. `pnpm build:data` regenerates
without a full build, `pnpm build:data:force` refetches. The parser's invariants
are in `apps/hebrew-tools/CLAUDE.md` under "OSHB data pipeline" — read those
before changing it.

A second script, `scripts/build-vocabulary.mjs`, merges the course vocabulary
handout with that corpus to produce `src/data/vocabulary-garrett.ts`. It is **not**
part of `pnpm build` — its output is committed source, so the app never needs a
24 MB corpus to know what a word means. Run it with `pnpm build:vocab` (after
`pnpm build:data`), and `pnpm build:vocab:check` to verify the committed file is
current. The split of authority between the handout and OSHB is load-bearing and
documented in `apps/hebrew-tools/CLAUDE.md` under "Split authority: the handout
and OSHB".
