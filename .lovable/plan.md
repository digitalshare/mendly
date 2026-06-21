# Visit-to-Visit Recovery Loop

Wires the full Mendly cycle: visit transcript → plan → lived experience → prep for next visit → discussion list → loop back. Built and tested stage-by-stage; each stage gate must pass before moving on.

## Stage 1 — Transcript → Plan in chat

**Goal:** A visit transcript ingested at `/visits` becomes a real, content-derived plan via chat.

- Extend `ingestCase` so the extracted visit summary is persisted to `public.events` as `kind='visit_summary'` with the full structured payload (diagnosis, restrictions, meds, exercises, follow-up date) and a stable `case_id`. Also write a durable HydraDB memory per clinical fact (`topic=diagnosis|restriction|medication|exercise|appointment`, `source_event_id`, `related_to=case_id`).
- In `src/lib/chat.functions.ts`, when the user asks anything plan-shaped ("what should I plan", "build me a plan", "based on the doctor…"), the chat agent loads the most recent `visit_summary` event + relevant HydraDB memories and asks the model to return a structured plan JSON (`{ title, summary, exercises[], restrictions[], medications[], follow_up_date, source_case_id }`). The reply renders as the existing `ProposedPlanCard`.
- Confirm → existing `plans` insert path runs with `source_case_id` + `source_event_id` columns (new). The Curator then writes durable memories for each plan item with `related_to=plan_item_id`.

**Stage 1 tests (run before continuing):**
- Test 1: upload sample transcript → ask in chat → proposed plan reflects transcript's actual instructions (step-ups not lunges, cycling added, ibuprofen as-needed). Confirm → My Recovery shows it. Verify via `events` (`visit_summary` + `plan_confirmed`) and HydraDB read-back (durable memories exist with `source_event_id`).

## Stage 2 — Track lived experience against the plan

**Goal:** Plan-linked capture + pattern promotion.

- Extend `curator.server.ts`:
  - When an active plan exists, pass `activePlan = { plan_id, items: [{id, label, topic}] }` into the Curator prompt. Curator must set `related_to` to the matching plan_item_id (or `plan_id` if no specific item).
  - Pattern detection: before upserting, query HydraDB for working memories with same `topic` + `related_to` from this user; if `reinforcement_count + new occurrences >= 3`, emit `promote` (tier becomes `durable`, importance `high`, text rewritten as a pattern e.g. "Lunges have caused knee pain 3 sessions in a row"). Old working memories get `superseded_by` the new durable one and are deleted from HydraDB.
- Drop pure noise per existing rule.

**Stage 2 tests:**
- Test 2: "lunges hurt again today" → `curator_memory_upserted` event with `related_to` = plan/exercise id, `topic=symptom`.
- Test 3: same complaint across 3 turns → final state is one durable pattern memory, prior workings superseded; `curator_promoted` event emitted.
- Confirm "Nice weather today" still emits `curator_memory_dropped_noise`.

## Stage 3 — Prep trigger

**Goal:** Detect upcoming visit, switch retrieval to prep mode.

- Add intent detector in `chat.functions.ts` (regex for "appointment|follow[- ]?up|seeing the doctor|visit (on|next)" + date/day-of-week extraction). When matched, sets `prepMode=true` for this turn.
- Also accept an explicit quick-action: new `QuickActionChip` "I have an appointment" on chat composer → posts a synthetic message that flips prepMode.
- Server stores an `appointment` row (new table) with `scheduled_for` and `status='upcoming'`.
- Retrieval in prep mode:
  - Determine `since` = max(last visit event timestamp, now − 30d).
  - `queryMemoriesAdaptive` is called with `recency_bias: 0.7` and multiple topic-scoped queries: symptoms, exercises causing pain, missed sessions, medication effects, restrictions, questions raised. Use a wide `top_k` (e.g. 30) then rerank: items with `created_at >= since` boosted; durable unresolved (importance=high, no `resolved_at`) always included even if older. Emit `curator_prep_retrieval` event with the chosen `recency_bias`, `since`, and result IDs for verification.

**Stage 3 tests:**
- Test 4: "follow-up Friday" → `appointment` row created, prep mode fires, server returns discussion list.
- Test 5: events log shows `curator_prep_retrieval` with `recency_bias>=0.5` and `since` = last visit; recent items rank top.
- Test 6: pre-seed an older unresolved durable concern → confirm it still appears (lower).
- Test 10 (scope): cross-user check — log a memory as user A, run prep as user B → none of A's items appear.

## Stage 4 — Editable discussion list

**Goal:** Persistent, editable checklist with grounded "why" + return loop.

- New table `discussion_items` (id, user_id, appointment_id, label, why, source_memory_ref, checked, created_at, updated_at). User-scoped RLS.
- Server fn `buildDiscussionList(appointmentId)` runs the Stage 3 retrieval, asks the curator model to produce 4–8 items each with `{label, why}` where `why` references the actual memory text. Inserts into `discussion_items`.
- UI:
  - New `DiscussionListCard` component (checkboxes, add-item input, delete) reused in chat (rendered when the assistant message has `kind: discussion_list`), `Today` (banner if upcoming appointment), and reopened from a notification.
  - Chat-side editing: when the user says "add a question about X" while a discussion list is open in this thread, server fn `addDiscussionItem` inserts and the card refreshes.
- Return loop: existing visit ingestion stays. When a new `visit_summary` event lands and an active plan exists, Curator runs supersede on clinical facts whose values changed (diff old plan items vs new summary). A `pointer` notification is created summarizing changes ("Stop scheduled ibuprofen…").

**Stage 4 tests:**
- Test 7: card renders as checklist; add via chat works; tick persists across reload; reopen from notification opens same card.
- Test 8: every suggested item has a non-empty `why` referencing a real memory id present in HydraDB.
- Test 9: log a new visit changing the plan → My Recovery updates, Curator emits `curator_memory_superseded` for changed facts, pointer notification created.

## Final regression
Re-run tests 1–10 end-to-end via the demo script.

## Technical details

- New tables (single migration): `appointments`, `discussion_items`. Add columns `source_case_id uuid`, `source_event_id uuid` to `plans`. Add `resolved_at timestamptz`, `case_id uuid` to relevant `events` payload (payload-only, no column). RLS scoped to `auth.uid()` on both, GRANTs to `authenticated` + `service_role`.
- No new external providers; reuse Nebius for curator + main chat.
- Verification approach: every stage's "report back" reads `events` rows + does a HydraDB query directly (via a dev-only `inspectMemory` server fn gated by `requireSupabaseAuth`) so we judge by stored state, not chat text.
- Out of scope: voice transcription of the in-person visit, cron-based decay sweep, calendar export.
