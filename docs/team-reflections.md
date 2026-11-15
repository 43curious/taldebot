# Post-project team reflections

Issue #20 adds a dated, named reflection after an activity. From the dashboard, use **Galderak editatu** to prepare both phases and **Ebaluazioa aktibatu** to enable evaluation for that project. **Balorazioak** also lists reflections by degree/class. The teams and monitoring pages also link to **Talde-lanaren balorazioa**. A confirmed assignment is required; every formation method works without a preparation survey. Saving a draft, confirming teams or changing project status never launches a reflection.

Review the degree/class under which the collection will appear in **Balorazioak** and **Inkestak**, the confirmed revision/date, teams, audience and bounded bilingual questionnaire. Select an earlier confirmed revision if teams changed during the work. **Balorazioa hasi** explicitly records that the work is finished, even if the activity is still active. The collection retains the assignment ID, original project ID/name, revision/date/author, named membership and audience snapshots. This records the allocation being reviewed, not proof of collaboration. Later roster, attendance, names or team changes cannot move responses between teams.

The reflection appears in the existing Inkestak list as **Proiektu osteko balorazioa**, with a return to the activity. Each team's compact participant list offers **Bete inkesta ikaslearen partez** and retains teacher entry acknowledgement, authenticated attribution and a return to the collection. Open **Ikasleentzako estekak prestatu** to prepare and copy a personal link for each pending student. Preparing a link replaces that student's previous invitation; it expires after 30 days, or sooner when access is revoked or the collection closes. Links are generated explicitly and are never emailed automatically. Survey-token entry supports Basque and English. Completion belongs only to this collection and never changes preparation completion.

## Previously created groups

Imported groups can be evaluated with **Talde hauek ebaluatzeko erabili** on their teams page. When several saved distributions exist, the teacher explicitly selects the one used in the project. The page opens an available distribution by default, including projects with only v1 groups. The dashboard and Balorazioak link to this review instead of requiring regeneration.

The review checks every saved participant against that project and an unambiguous student identity. It preserves the selected team numbers and members, including people marked absent later, and leaves later additions outside those earlier teams. Invalid, duplicate, ambiguous, cross-project or replaced source rows block activation rather than changing membership. Current formation rules continue to govern future team proposals; this review records the earlier membership reported by the teacher.

Activating evaluation atomically creates the teacher's dated confirmation, the reviewed membership and the reflection. Original groups and imported drafts remain unchanged. The confirmation retains the source draft and a null formation-input snapshot: its current review date does not invent the date or inputs of the original grouping. A failed launch rolls back the confirmation as well. Repeated successful submissions reuse the same review and collection. Replacing another confirmed allocation requires reviewing that current allocation; earlier revisions remain in history. An existing open evaluation must be closed before another distribution can be adopted.

## Project code and question editing

After evaluation is activated, students enter the same project code on the landing page, choose their name again, and answer the captured team's post-project questionnaire. Preparation completion does not block evaluation. The shared code grants entry to that project's active collection only; it never exposes other students' answers. The server rechecks the active phase, collection state, identity, audience and captured teammates on every save. Old preparation forms cannot submit after the switch. Closing evaluation leaves the code closed instead of returning to preparation.

**Galderak editatu** opens two tabs per project: before teams and after the project. Select a question to edit its text directly; English wording is inside a disclosure. Add, remove and reorder questions, or add a free-text question. Self/peer rubric wording and weights are edited together. The preview follows the selected question. Free-text responses are optional and limited to 1500 characters.

Saving preparation questions creates the code's versioned preparation collection from the exact project audience, including named membership snapshots. It requires verified student identities and a class. It can replace an unanswered preparation collection, retaining the earlier collection closed. Once responses exist, preparation questions are read-only. Preparation saves feed existing student assessments/preferences and project completion. Post-project saves configure the next evaluation, preserving any already-open collection's questions.

## Answer meanings

The five stable agreement meanings are overall experience, workload, communication, decisions/difficulties and participation. Their scale is integer **1–5 agreement**, independent of skill self-assessments. Numeric values are never preselected. **Cannot assess**, **did not participate** and unanswered/null remain distinct. The version retains Basque/English questions, explanations, all five anchor labels and answer-option wording. All three optional text fields have a 1500-character limit.

Actual-collaboration answers are directed and limited to the respondent's captured teammates: **yes**, **no in this activity**, **unsure**, or unanswered. Only explicit yes answers create `activity_collaborations`, atomically with the immutable survey response. Those evidence rows retain respondent, peer, response, collection and original activity identity. The response retains negative/unsure accounts; no answer becomes a lifetime `never` claim. Assignment and silence create no evidence, and one account never invents a reciprocal account. These rows do not change generator weights, pair counts, preferences, grades or teacher restrictions.

Students can flag a different actual working arrangement without rewriting the assignment, and request a private teacher conversation with explicit yes/no or unknown. Free text stays optional; no difficult-peer naming, ranking or justification is required. The form explains named access by currently responsible teachers and masters, peer privacy and the absence of academic grading. Conversation requests are displayed for later follow-up; they send no automatic notification or contact promise.

## Configurable self and peer rubric

Before launch, choose one to four criteria: responsibility, contribution, listening/cooperation and initiative. Selected criteria have integer weights from 1 to 100, totaling 100%. The default is 25% each. The same observed behaviors are asked about oneself and every other captured teammate on a frequency scale: **1 never, 2 rarely, 3 sometimes, 4 often, 5 always**. No numeric answer is preselected. Cannot assess, non-participation and unanswered remain distinct.

The launched questionnaire stores criterion IDs, weights, bilingual wording and anchors in its existing versioned JSON. No new database migration is needed for the rubric. Earlier collections keep their original questions and never receive invented self/peer data.

The student form has four steps: team experience, self-assessment, peer assessment and reflection. Moving between steps retains answers. Peer ratings are validated against the captured team, exclude the respondent and never create collaboration evidence.

For a complete rubric, the weighted total is `Σ(rating × weight) / Σ(weight)` on the original 1–5 scale. Self-assessment uses the student's complete rubric. Peer assessment averages complete rubrics received from other teammates. Incomplete rubrics remain visible by criterion, with their numeric counts and range, but produce no weighted total. Missing, cannot-assess and non-participation answers never become zero. The self-minus-peer difference is available only when both totals exist.

The team self/peer totals average available individual totals, giving each student equal weight. Participation, valid numeric counts and complete-rubric counts remain visible alongside results. These are project-scoped reported perceptions; the teacher decides how to use them in academic assessment. No final grade or ranking is generated.

## Debrief and history

The collection leads with a team overview, overall experience mean, self/peer totals and answered/eligible/pending counts. Each team shows the five experience dimensions with numeric means and valid counts. A team without responses shows **Oraindik ez dago iritzirik**. Explicit non-participation is separate from pending completion and from unavailable assessments. Open **Balorazioen banaketa** to inspect each question's five counts, valid count and separate cannot-assess/non-participation/unknown counts. The original distributions remain available alongside means; there is no leaderboard or automatic good/bad classification.

Open each named account for its original version/date, student-versus-teacher attribution, actual-collaboration answers, mismatch and optional reflections. Explicit conversation requests show the student's full name prominently. The ongoing student report links the student's dated reflection back to this activity, revision and team; it does not label their personality or change preferences.

**Erantzunak CSV** includes collection/version/dates, original question and option wording in both languages, scale, explicit unknowns, activity/assignment/team/membership, represented student and entry provenance. Unanswered reviewed teammates are exported as null rather than negative answers. **Auto- eta koebaluazioa CSV** exports each student/criterion, frozen weight, self/peer result, complete-rubric counts, weighted totals, difference and team totals, with collection/version context. Both exports use existing spreadsheet-formula escaping and private/no-store response headers.

**Balorazioaren aukerak → Balorazioa itxi** blocks further submissions while keeping all results readable. Repeating a successful launch returns the same collection. Another launch is rejected while that revision's collection is open; the page offers **Balorazioan jarraitu**. After closure, a fresh explicit launch creates separate dated follow-up history. Retrying the original successful launch never creates a follow-up.

## Permissions, retention and deployment

Launch/review, reading, teacher save, token save and export recheck current accounts/responsibility, project access and captured audience. Save validates collection state and peers against captured team membership; teacher provenance is supplied by the authenticated server account. API submissions reject extra provenance/attribution fields. Responses are unique and immutable per student/collection. Response, invitation consumption and positive collaboration evidence commit or roll back together.

Archival blocks launch/submission and revokes existing tokens. Restoration does not revive those tokens. Closing is independent of activity status. Permanent project deletion preserves collections, snapshots, responses, normalized activity evidence and confirmed assignment history. Deleted-project source records include the retained collection IDs. Deleted projects cannot accept more answers; current responsibility still controls access to retained data.

Apply additive migrations through **0009_project_survey_phases.sql** to a backed-up target before deploying. Migration 0009 adds nullable project questionnaire settings; existing projects retain their original preparation flow until configured or evaluation is activated:

```sh
npm run db:migrate -- --local
# After backing up the intended deployment database:
npm run db:migrate -- --remote
```

Existing collections default to preparation with no invented assignment context. No production database was migrated during this work. Tests use disposable SQLite databases and cover pre-0008 upgrade/rerun preservation, all four formation methods, immutable context, local completion, directed evidence, transactional rollback, permissions, lifecycle retention, distributions and attributed formula-safe CSV. Chromium checks exercise a 390px keyboard/teacher flow with a failed save and retry, English token completion, debrief, CSV, student history, closure and a separately launched follow-up; these are viewport-emulated checks, not physical-device tests.
