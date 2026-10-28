# Post-project team reflections

Issue #20 adds a dated, named reflection after an activity. Open **Talde-lanaren balorazioa** from its teams or monitoring page. A confirmed assignment is required; every formation method works without a preparation survey. Saving a draft, confirming teams or changing project status never launches a reflection.

Review the degree/class under which the collection will appear in **Inkestak**, the confirmed revision/date, teams, audience and bounded bilingual questionnaire. Select an earlier confirmed revision if teams changed during the work. **Balorazioa hasi** explicitly records that the work is finished, even if the activity is still active. The collection retains the assignment ID, original project ID/name, revision/date/author, named membership and audience snapshots. This records the allocation being reviewed, not proof of collaboration. Later roster, attendance, names or team changes cannot move responses between teams.

The reflection appears in the existing Inkestak list as **Proiektu osteko balorazioa**, with a return to the activity. Each team's compact participant list offers **Bete inkesta ikaslearen partez** and retains teacher entry acknowledgement, authenticated attribution and a return to the collection. It creates no personal invitations. Existing survey-token entry supports this collection explicitly, including English; there is no new distribution UI and no teacher-facing link generation/copy. Completion belongs only to this collection and never changes preparation completion.

## Answer meanings

The five stable agreement meanings are overall experience, workload, communication, decisions/difficulties and participation. Their scale is integer **1–5 agreement**, independent of skill self-assessments. Numeric values are never preselected. **Cannot assess**, **did not participate** and unanswered/null remain distinct. The version retains Basque/English questions, explanations, all five anchor labels and answer-option wording. All three optional text fields have a 1500-character limit.

Actual-collaboration answers are directed and limited to the respondent's captured teammates: **yes**, **no in this activity**, **unsure**, or unanswered. Only explicit yes answers create `activity_collaborations`, atomically with the immutable survey response. Those evidence rows retain respondent, peer, response, collection and original activity identity. The response retains negative/unsure accounts; no answer becomes a lifetime `never` claim. Assignment and silence create no evidence, and one account never invents a reciprocal account. These rows do not change generator weights, pair counts, preferences, grades or teacher restrictions.

Students can flag a different actual working arrangement without rewriting the assignment, and request a private teacher conversation with explicit yes/no or unknown. Free text stays optional; no difficult-peer naming, ranking or justification is required. The form explains named access by currently responsible teachers and masters, peer privacy and the absence of academic grading. Conversation requests are displayed for later follow-up; they send no automatic notification or contact promise.

## Debrief and history

The collection leads with teams and answered/eligible/pending counts. A team without responses shows **Oraindik ez dago iritzirik**. Explicit non-participation is separate from pending completion and from unavailable assessments. Open **Balorazioen banaketa** to inspect each question's five counts, valid count and separate cannot-assess/non-participation/unknown counts. There is no average, leaderboard or automatic good/bad classification.

Open each named account for its original version/date, student-versus-teacher attribution, actual-collaboration answers, mismatch and optional reflections. Explicit conversation requests show the student's full name prominently. The ongoing student report links the student's dated reflection back to this activity, revision and team; it does not label their personality or change preferences.

**Erantzunak CSV** includes collection/version/dates, original question and option wording in both languages, scale, explicit unknowns, activity/assignment/team/membership, represented student and entry provenance. Unanswered reviewed teammates are exported as null rather than negative answers. It uses existing spreadsheet-formula escaping and private/no-store response headers.

**Balorazioaren aukerak → Balorazioa itxi** blocks further submissions while keeping all results readable. Repeating a successful launch returns the same collection. Another launch is rejected while that revision's collection is open; the page offers **Balorazioan jarraitu**. After closure, a fresh explicit launch creates separate dated follow-up history. Retrying the original successful launch never creates a follow-up.

## Permissions, retention and deployment

Launch/review, reading, teacher save, token save and export recheck current accounts/responsibility, project access and captured audience. Save validates collection state and peers against captured team membership; teacher provenance is supplied by the authenticated server account. API submissions reject extra provenance/attribution fields. Responses are unique and immutable per student/collection. Response, invitation consumption and positive collaboration evidence commit or roll back together.

Archival blocks launch/submission and revokes existing tokens. Restoration does not revive those tokens. Closing is independent of activity status. Permanent project deletion preserves collections, snapshots, responses, normalized activity evidence and confirmed assignment history. Deleted-project source records include the retained collection IDs. Deleted projects cannot accept more answers; current responsibility still controls access to retained data.

Apply additive migration **0008_team_reflections.sql to a backed-up target before deploying**:

```sh
npm run db:migrate -- --local
# After backing up the intended deployment database:
npm run db:migrate -- --remote
```

Existing collections default to preparation with no invented assignment context. No production database was migrated during this work. Tests use disposable SQLite databases and cover pre-0008 upgrade/rerun preservation, all four formation methods, immutable context, local completion, directed evidence, transactional rollback, permissions, lifecycle retention, distributions and attributed formula-safe CSV. Chromium checks exercise a 390px keyboard/teacher flow with a failed save and retry, English token completion, debrief, CSV, student history, closure and a separately launched follow-up; these are viewport-emulated checks, not physical-device tests.
