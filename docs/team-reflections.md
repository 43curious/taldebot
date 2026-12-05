# Post-project team reflections

Issue #20 adds a dated, named reflection after an activity. The dashboard has three tabs: **Irekiak**, **Balorazioan** and **Artxibatuak**. Every card shows the same things: title link, access code, status tag (Taldekatzen, Taldekatuta, Baloratzen, Baloratuta, Artxibatuta), a progress bar while a survey is collecting answers (teal for teams, orange for evaluation) and the ⋯ menu. The title opens the stage's view: survey progress, teams, evaluation progress (with provisional results one link away) or results. An evaluation counts as Baloratuta once it is closed or everyone has answered. From a project's **⋯** menu, use **Galderak editatu** to prepare both phases; once teams are confirmed, **⋯ → Balorazioa hasi** enables evaluation after a confirmation. The teams and monitoring pages also link to **Talde-lanaren balorazioa**. A confirmed assignment is required; every formation method works without a preparation survey. Saving a draft, confirming teams or changing project status never launches a reflection.

Review the degree/class under which the collection will appear in the dashboard's **Balorazioan** tab and **Inkestak**, the confirmed revision/date, teams, audience and bounded bilingual questionnaire. Select an earlier confirmed revision if teams changed during the work. **Balorazioa hasi** explicitly records that the work is finished, even if the activity is still active. The collection retains the assignment ID, original project ID/name, revision/date/author, named membership and audience snapshots. This records the allocation being reviewed, not proof of collaboration. Later roster, attendance, names or team changes cannot move responses between teams.

The reflection appears in the existing Inkestak list as **Proiektu osteko balorazioa**, with a return to the activity. Each team's compact participant list offers **Bete inkesta ikaslearen partez** and retains teacher entry acknowledgement, authenticated attribution and a return to the collection. Open **Ikasleentzako estekak prestatu** to prepare and copy a personal link for each pending student. Preparing a link replaces that student's previous invitation; it expires after 30 days, or sooner when access is revoked or the collection closes. Links are generated explicitly and are never emailed automatically. Survey-token entry supports Basque and English. Completion belongs only to this collection and never changes preparation completion.

## Previously created groups

Imported groups can be evaluated with **Talde hauek ebaluatzeko erabili** on their teams page. When several saved distributions exist, the teacher explicitly selects the one used in the project. The page opens an available distribution by default, including projects with only v1 groups. The dashboard links to this review instead of requiring regeneration.

The review checks every saved participant against that project and an unambiguous student identity. It preserves the selected team numbers and members, including people marked absent later, and leaves later additions outside those earlier teams. Invalid, duplicate, ambiguous, cross-project or replaced source rows block activation rather than changing membership. Current formation rules continue to govern future team proposals; this review records the earlier membership reported by the teacher.

Activating evaluation atomically creates the teacher's dated confirmation, the reviewed membership and the reflection. Original groups and imported drafts remain unchanged. The confirmation retains the source draft and a null formation-input snapshot: its current review date does not invent the date or inputs of the original grouping. A failed launch rolls back the confirmation as well. Repeated successful submissions reuse the same review and collection. Replacing another confirmed allocation requires reviewing that current allocation; earlier revisions remain in history. An existing open evaluation must be closed before another distribution can be adopted.

## Project code and question editing

After evaluation is activated, students enter the same project code on the landing page, choose their name again, and answer the captured team's post-project questionnaire. Preparation completion does not block evaluation. The shared code grants entry to that project's active collection only; it never exposes other students' answers. The server rechecks the active phase, collection state, identity, audience and captured teammates on every save. Old preparation forms cannot submit after the switch. Closing evaluation leaves the code closed instead of returning to preparation.

**Galderak editatu** opens two tabs per project: before teams and after the project. Select a question to edit its text directly; English wording is inside a disclosure. Add, remove and reorder questions, or add a free-text question. Self/peer contribution questions are edited together on the same 1–10 scale. The preview follows the selected question. Free-text responses are optional and limited to 1500 characters.

Saving preparation questions creates the code's versioned preparation collection from the exact project audience, including named membership snapshots. It requires verified student identities and a class. It can replace an unanswered preparation collection, retaining the earlier collection closed. Once responses exist, preparation questions are read-only. Preparation saves feed existing student assessments/preferences and project completion. Post-project saves configure the next evaluation, preserving any already-open collection's questions.

## Two-part module evaluation

New evaluations have two steps. **Nire bilakaera** repeats the skills actually asked in the project's preparation questionnaire, with the same explanations and 1–10 scale. Students read each explanation and assess their current professional and interpersonal skills. Their own initial answer is shown as a reference. Scores start unanswered; a missing initial or final answer never becomes a midpoint or zero. The comparison describes perceived progress, not an objective skills test.

At launch, the assignment snapshot captures each student's earliest preparation assessment from this project. Versioned preparation responses and historical project surveys are supported through exact student identity links. Another module's assessments, independent updates, future records and withdrawn assessments are excluded. Historical responses without an identity link are skipped. The baseline stays fixed if profiles, preparation data or project settings change later. No initial answer means no calculated change for that skill.

**Auto- eta koebaluazioa** asks for one overall contribution score for oneself and one for each captured teammate: integer **1–10**, considering work, responsibility and collaboration across the module. The same standard applies to self and peers. Scores are optional and start unanswered. Only captured teammates can be rated; self is stored separately. Ratings never create collaboration evidence. Answers remain named and teacher-private; the form explains that they inform the tutor's assessment and that the tutor decides the final grade.

Below the scores, students can write a short optional comment about their own contribution and one about each captured teammate (up to 1000 characters each). Comments follow the scores' rules: named, teacher-private, limited to captured teammates, and never collaboration evidence. Empty comments count as unanswered. Self and teammate comments are configured together and only alongside the 1–10 scores; evaluations launched earlier keep their questions. The report lists each student's received comments, their own first, under **Iruzkinak**, and the evaluation CSV adds them in **Jasotako iruzkinak**. No comment is sent to an external service.

The questionnaire uses the existing versioned JSON; no migration beyond 0009 is required. Old saved rubric templates are simplified for future launches, retaining teacher-added custom text questions. Already launched evaluations retain their original questions, scales and answers.

## Matrix and tutor adjustments

The report shows one tab per captured team, each with **Kuantitatiboa** (matrix, skill progress and indices) and **Kualitatiboa** (received comments) sub-tabs. Matrix cells use one teal ramp by score with the value printed; the self-assessment diagonal has a dark frame. Delta and adjustment are tinted teal above the group and orange below, always with their sign. Index rows add the peer-only mean and received/expected ratings. It calls each student's mean their coefficient (**koefizientea**), the group mean the group coefficient, and the difference the delta; CSV column names stay unchanged so existing spreadsheets keep working. **Rows are evaluators; columns are recipients.** The diagonal shows self-assessments. Each student's mean includes all numeric scores received, including their own. The group mean averages the available student means, giving each recipient equal weight even when coverage differs.

`difference = student mean − group mean`

`adjustment = max(−2, min(2, difference))`

For example, a student mean of 7.3 against a group mean of 8.0 gives a −0.7 point adjustment. Calculations use unrounded means; the interface displays one decimal. Both the raw difference and bounded adjustment are visible. This is an additive suggestion for the tutor, not a multiplier or an automatically assigned final grade. Clamping individual differences does not guarantee the bounded adjustments sum to zero.

Unknown ratings are excluded, never treated as zero. A student with no numeric scores has no mean or adjustment. Groups without numeric scores have no mean. Missing ratings make the entire team's results provisional, with received/expected counts alongside the means. A one-person team uses its self-assessment and has no peer mean.

**Gaitasunen bilakaera · hasiera eta amaiera** shows each student's initial/final skill scores and differences. **Jatorrizko erantzunak eta jarraipena** retains the original version/date, student-versus-teacher attribution and teacher entry for pending students. Student history links return to the student's matrix column. The matrix scrolls within its own region on small screens.

**Erantzunak CSV** retains original wording, scale, response and provenance. **Auto- eta koebaluazioa CSV** includes all raters across all teams, student/group means, raw differences, bounded adjustments, coverage, provisional status and initial/final skill changes. Column names retain stable IDs/keys to distinguish duplicate names or labels. **Excel · orri bat taldeko** writes one sheet per team with the quantitative table (matrix, coefficients, delta, adjustment, skill progress) and the qualitative comments. Values are written as literal cells, never formulas. All exports retain private/no-store headers; the CSVs keep formula escaping.

## Historical 1–5 evaluations

Previously launched versions keep their agreement questions and configurable weighted self/peer rubrics on their original 1–5 scales. Explicit cannot-assess, non-participation and unknown values remain distinct. Complete rubrics produce weighted means; incomplete rubrics remain available by criterion. Their original four-step form, distributions, teacher conversation requests and CSV remain supported.

When those versions ask about actual collaboration, only explicit directed yes answers create activity evidence, atomically with the response. Assignment, numeric scores, silence and negative/unsure accounts never invent collaboration or reciprocal claims.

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

Existing collections default to preparation with no invented assignment context. Tests use disposable SQLite databases and cover module-scoped initial assessment boundaries, matrix orientation, self inclusion, equal student weighting, missing values, ±2 limits, initial/final changes, as well as pre-0008 upgrade/rerun preservation, all four formation methods, immutable context, local completion, directed evidence, transactional rollback, permissions, lifecycle retention, distributions and attributed formula-safe CSV. Chromium checks exercise the two-step project-code flow, the −0.7 example, multi-team CSV, question editing and 390px layouts, alongside the historical keyboard/teacher flow with a failed save and retry, English token completion, debrief, CSV, student history, closure and a separately launched follow-up; these are viewport-emulated checks, not physical-device tests.
