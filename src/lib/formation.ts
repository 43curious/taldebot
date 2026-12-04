import { isArchivedProject } from './projectLifecycle';
import { and, eq, inArray, isNull, ne, or } from 'drizzle-orm';
import {
    projects,
    students,
    teamDrafts,
    teams,
    confirmedAssignments,
    assignmentMembers,
    pairingRestrictions,
} from '../../db/schema';
import type { AppDatabase } from './db';
import {
    requireProject,
    canReadStudent,
    teachingAccess,
    type TeacherAccess,
} from './access';
import { knowledgeSourceLabel } from './knowledgeContext';
import { InputError } from './input';
import { loadFormationPeople, loadFormationProfiles } from './studentProfiles';
import type { DataSession } from './studentIdentity';
import { academicPeriod } from './studentIdentity';
import { createTeams, type StudentData } from './teamMatcher';
import { createTeamsV1 } from './teamMatcherV1';
import { randomAllocation, validateTeamSizes } from './formationMethods';
import { applyRestrictions, validateAllocation } from './allocationRules';
export { applyRestrictions, validateAllocation } from './allocationRules';
import { locationAllocation } from './locationFormation';
import { skillScale, type Skills } from './skills';
import {
    improveSurveyAllocation,
    surveyAllocationSummary,
} from './surveyFormation';
import type {
    AssessmentValues,
    Allocation,
    FormationMethod,
    FormationSnapshot,
    HistoryMode,
} from './trackingTypes';

const baseline = (value: number | undefined) =>
    value ?? skillScale.defaultValue;
function algorithmSkills(values: AssessmentValues): Skills {
    return {
        skillsNarrative: {
            creativity: baseline(values.skillsNarrative.creativity),
            writing: baseline(values.skillsNarrative.writing),
            references: baseline(values.skillsNarrative.references),
            communication: baseline(values.skillsNarrative.communication),
        },
        skillsTechnical: {
            camera: baseline(values.skillsTechnical.camera),
            sound: baseline(values.skillsTechnical.sound),
            editing: baseline(values.skillsTechnical.editing),
        },
        skillsManagement: {
            planning: baseline(values.skillsManagement.planning),
            production: baseline(values.skillsManagement.production),
        },
        skillsSoft: {
            leadership: baseline(values.skillsSoft.leadership),
            listening: baseline(values.skillsSoft.listening),
            proactivity: baseline(values.skillsSoft.proactivity),
            teamwork: baseline(values.skillsSoft.teamwork),
            motivation: baseline(values.skillsSoft.motivation),
            conflict: baseline(values.skillsSoft.conflict),
        },
    };
}
const pairKey = (first: number, second: number) =>
    [first, second].sort((a, b) => a - b).join(':');

export async function confirmedPairHistory(
    db: DataSession,
    selectedIds: number[],
    excludingProjectId?: number,
) {
    if (!selectedIds.length) return [];
    const selected = new Set(selectedIds);
    const assignments = await db.query.confirmedAssignments.findMany({
        columns: { allocation: true, originProjectId: true },
        where: and(
            excludingProjectId === undefined
                ? undefined
                : ne(confirmedAssignments.originProjectId, excludingProjectId),
            inArray(
                confirmedAssignments.id,
                db
                    .select({ id: assignmentMembers.assignmentId })
                    .from(assignmentMembers)
                    .where(inArray(assignmentMembers.studentId, selectedIds)),
            ),
        ),
    });
    const byPair = new Map<
        string,
        { student1Id: number; student2Id: number; projects: Set<number> }
    >();
    for (const assignment of assignments) {
        for (const team of assignment.allocation) {
            const ids = team.studentIds.filter((id) => selected.has(id));
            for (let i = 0; i < ids.length; i++)
                for (let j = i + 1; j < ids.length; j++) {
                    const key = pairKey(ids[i], ids[j]);
                    const row = byPair.get(key) ?? {
                        student1Id: Math.min(ids[i], ids[j]),
                        student2Id: Math.max(ids[i], ids[j]),
                        projects: new Set(),
                    };
                    row.projects.add(assignment.originProjectId);
                    byPair.set(key, row);
                }
        }
    }
    return [...byPair.values()].map((row) => ({
        student1Id: row.student1Id,
        student2Id: row.student2Id,
        projects: row.projects.size,
    }));
}

export async function formationInputs(
    db: DataSession,
    access: TeacherAccess,
    projectId: number,
    options: { historyMode?: HistoryMode; method?: FormationMethod } = {},
) {
    requireProject(access, projectId);
    const [project, participants] = await Promise.all([
        db.query.projects.findFirst({ where: eq(projects.id, projectId) }),
        db.query.students.findMany({
            where: eq(students.projectId, projectId),
        }),
    ]);
    if (!project) throw new InputError('Proiektua ez dago erabilgarri.', 404);
    return formationInputsForProject(
        db,
        access,
        project,
        participants,
        options,
    );
}

function formationScope(
    access: TeacherAccess,
    project: typeof projects.$inferSelect,
    participants: (typeof students.$inferSelect)[],
) {
    const projectId = project.id;
    requireProject(access, projectId);
    if (isArchivedProject(project))
        throw new InputError('Proiektua ez dago erabilgarri.', 404);
    if (project.surveySettings?.evaluationOnly)
        throw new InputError('Jarduera hau ebaluaziorako bakarrik da.', 409);
    if (
        participants.some(
            (row) =>
                row.projectId !== projectId ||
                row.studentRecordId === null ||
                !canReadStudent(access, row.studentRecordId),
        )
    )
        throw new InputError(
            'Parte-hartzaileen identitateak edo baimenak berrikusi behar dira.',
            403,
        );
    const ids = participants.map((row) => row.studentRecordId!);
    if (new Set(ids).size !== ids.length)
        throw new InputError(
            'Proiektuan identitate bikoiztuak daude. Berrikusi loturak.',
            409,
        );
    const activeIds = participants
        .filter((row) => !row.isExcluded)
        .map((row) => row.studentRecordId!);
    const period = project.academicPeriod || academicPeriod();
    return { ids, activeIds, period };
}

function formationRestrictions(
    db: DataSession,
    projectId: number,
    period: string,
    activeIds: number[],
) {
    if (!activeIds.length) return [];
    return db.query.pairingRestrictions.findMany({
        columns: {
            id: true,
            student1Id: true,
            student2Id: true,
            reviewAt: true,
        },
        where: and(
            isNull(pairingRestrictions.withdrawnAt),
            inArray(pairingRestrictions.student1Id, activeIds),
            inArray(pairingRestrictions.student2Id, activeIds),
            or(
                and(
                    eq(pairingRestrictions.scope, 'project'),
                    eq(pairingRestrictions.projectId, projectId),
                ),
                and(
                    eq(pairingRestrictions.scope, 'period'),
                    eq(pairingRestrictions.academicPeriod, period),
                ),
            ),
        ),
    });
}

type FormationPerson = Awaited<ReturnType<typeof loadFormationPeople>>[number];

function formationRosterInputs(
    participants: (typeof students.$inferSelect)[],
    personFor: (id: number) => FormationPerson | undefined,
) {
    return participants.map((participant) => {
        const person = personFor(participant.studentRecordId!);
        const excluded = Boolean(participant.isExcluded);
        if (!person || (!excluded && person.needsReview))
            throw new InputError(
                'Ebatzi identitateen berrikuspena taldeak sortu aurretik.',
                409,
            );
        return {
            studentId: person.id,
            participantId: participant.id,
            name: participant.name,
            excluded,
            location: {
                town: person.termTimeTown,
                source: person.termTimeTownSource,
                updatedAt: person.termTimeTownUpdatedAt,
            },
        };
    });
}

export async function formationRosterForProject(
    db: DataSession,
    access: TeacherAccess,
    project: typeof projects.$inferSelect,
    participants: (typeof students.$inferSelect)[],
) {
    const { ids, activeIds, period } = formationScope(
        access,
        project,
        participants,
    );
    const [people, restrictions] = await Promise.all([
        loadFormationPeople(db, access, ids),
        formationRestrictions(db, project.id, period, activeIds),
    ]);
    const peopleById = new Map(people.map((person) => [person.id, person]));
    return {
        inputs: formationRosterInputs(participants, (id) => peopleById.get(id)),
        restrictions,
    };
}

export async function formationInputsForProject(
    db: DataSession,
    access: TeacherAccess,
    project: typeof projects.$inferSelect,
    participants: (typeof students.$inferSelect)[],
    options: { historyMode?: HistoryMode; method?: FormationMethod } = {},
) {
    const projectId = project.id;
    const { ids, activeIds, period } = formationScope(
        access,
        project,
        participants,
    );
    const method = options.method ?? 'survey';
    const includePreferences = method === 'survey';
    const [profiles, history, restrictions] = await Promise.all([
        loadFormationProfiles(db, access, ids, {
            projectId,
            academicPeriod: period,
            includePreferences,
        }),
        includePreferences
            ? confirmedPairHistory(db, activeIds, projectId)
            : [],
        formationRestrictions(db, projectId, period, activeIds),
    ]);
    const roster = formationRosterInputs(
        participants,
        (id) => profiles.get(id)?.person,
    );
    const active = new Set(activeIds);
    const snapshot: FormationSnapshot = {
        audience: project.audienceSnapshot,
        method,
        capturedAt: new Date().toISOString(),
        configuration: {
            projectType: project.projectType,
            numTeams: project.numTeams,
            targetTeamSize: project.targetTeamSize,
            fallbackSkillValue: skillScale.defaultValue,
            policyVersion: 'ongoing-tracking-v1',
        },
        projectName: project.name,
        academicPeriod: period,
        historyMode: options.historyMode ?? project.historyMode,
        inputs: roster.map((member) => {
            const profile = profiles.get(member.studentId)!;
            const activeTargets = (ids: number[]) =>
                ids.filter((id) => active.has(id));
            return {
                ...member,
                assessmentId: profile.assessment?.id ?? null,
                assessmentDate: profile.assessment?.submittedAt ?? null,
                assessmentSource: profile.assessment
                    ? knowledgeSourceLabel(profile.assessment)
                    : null,
                preferenceDate: profile.preference?.submittedAt ?? null,
                preferenceSubmissionId: profile.preference?.id ?? null,
                preferenceSources: Object.fromEntries(
                    Object.entries(profile.preferenceCoverage).flatMap(
                        ([kind, source]) =>
                            source
                                ? [
                                      [
                                          kind,
                                          {
                                              submissionId: source.id,
                                              surveyId: source.surveyId,
                                              date: source.submittedAt,
                                              questionnaireVersion:
                                                  source.questionnaireVersion,
                                          },
                                      ],
                                  ]
                                : [],
                    ),
                ),
                assessment: profile.values,
                preferences: {
                    comfort: activeTargets(profile.preferences.comfort),
                    preferWith: activeTargets(profile.preferences.preferWith),
                    preferAvoid: activeTargets(profile.preferences.preferAvoid),
                },
                needsReview:
                    profile.needsReview ||
                    !profile.assessment ||
                    profile.assessment.academicPeriod !== period,
            };
        }),
        history,
        restrictions,
    };
    return { project, participants, snapshot };
}

async function persistDraft(
    db: AppDatabase,
    access: TeacherAccess,
    projectId: number,
    version: 'v1' | 'v2',
    allocation: Allocation[],
    snapshot: FormationSnapshot,
    source: 'generated' | 'manual-adjustment',
    numTeams?: number,
) {
    return db.transaction(async (tx) => {
        const [draft] = await tx
            .insert(teamDrafts)
            .values({
                projectId,
                projectName: snapshot.projectName,
                algorithmVersion: version,
                allocation,
                inputSnapshot: snapshot,
                source,
                createdBy: access.actor.id,
                createdAt: new Date().toISOString(),
            })
            .returning();
        await tx
            .delete(teams)
            .where(
                and(
                    eq(teams.projectId, projectId),
                    eq(teams.algorithmVersion, version),
                ),
            );
        const participantIds = new Map(
            snapshot.inputs.map((input) => [
                input.studentId,
                input.participantId,
            ]),
        );
        if (allocation.length)
            await tx.insert(teams).values(
                allocation.map((team) => ({
                    projectId,
                    algorithmVersion: version,
                    draftId: draft.id,
                    teamNumber: team.teamNumber,
                    memberIds: team.studentIds.map((id) =>
                        participantIds.get(id)!,
                    ),
                    justification: team.justification,
                })),
            );
        await tx
            .update(projects)
            .set({
                historyMode: snapshot.historyMode,
                ...(numTeams === undefined ? {} : { numTeams }),
            })
            .where(eq(projects.id, projectId));
        return draft;
    });
}
export async function generateDraft(
    db: AppDatabase,
    access: TeacherAccess,
    projectId: number,
    version: 'v1' | 'v2',
    options: {
        historyMode?: HistoryMode;
        numTeams?: number;
        method?: 'survey' | 'random' | 'location';
    } = {},
) {
    const { project, snapshot } = await formationInputs(
        db,
        access,
        projectId,
        options,
    );
    const active = snapshot.inputs.filter((input) => !input.excluded);
    if (!active.length)
        throw new InputError('Proiektuan ez dago ikasle aktiborik.');
    const numTeams =
        options.numTeams ??
        project.numTeams ??
        Math.max(1, Math.round(active.length / (project.targetTeamSize || 4)));
    if (!Number.isInteger(numTeams) || numTeams < 1 || numTeams > active.length)
        throw new InputError(
            'Talde kopurua 1 eta ikasle aktiboen kopuruaren artekoa izan behar da.',
        );
    snapshot.configuration.numTeams = numTeams;
    if (snapshot.method === 'random' || snapshot.method === 'location') {
        if (snapshot.method === 'location')
            snapshot.locationPolicy = 'same-term-time-town-v1';
        const allocation =
            snapshot.method === 'location'
                ? locationAllocation(active, numTeams, snapshot.restrictions)
                : applyRestrictions(
                      randomAllocation(
                          active.map((input) => input.studentId),
                          numTeams,
                      ),
                      snapshot.restrictions,
                  );
        validateAllocation(
            allocation,
            active.map((input) => input.studentId),
            snapshot.restrictions,
        );
        return persistDraft(
            db,
            access,
            projectId,
            version,
            allocation,
            snapshot,
            'generated',
            numTeams,
        );
    }
    const data: StudentData[] = active.map((input) => ({
        id: input.studentId,
        name: input.name,
        skills: algorithmSkills(input.assessment),
        ...input.preferences,
        isExcluded: false,
    }));
    const weight =
        snapshot.historyMode === 'variety'
            ? 1
            : snapshot.historyMode === 'familiar'
              ? -1
              : 0.5;
    const generated =
        version === 'v1'
            ? createTeamsV1(
                  data,
                  numTeams,
                  project.projectType,
                  snapshot.history,
                  weight,
              )
            : createTeams(
                  data,
                  numTeams,
                  project.projectType,
                  snapshot.history,
                  snapshot.historyMode,
              );
    const proposal = generated.map((team) => ({
        teamNumber: team.teamNumber,
        studentIds: team.memberIds,
        justification: '',
    }));
    const repaired = applyRestrictions(proposal, snapshot.restrictions);
    const allocation =
        version === 'v2'
            ? improveSurveyAllocation(repaired, snapshot)
            : repaired;
    if (version === 'v2')
        snapshot.configuration.policyVersion = 'survey-swaps-v2';
    validateAllocation(
        allocation,
        active.map((input) => input.studentId),
        snapshot.restrictions,
    );
    const { explanations } = surveyAllocationSummary(allocation, snapshot);
    return persistDraft(
        db,
        access,
        projectId,
        version,
        allocation.map((team) => ({
            ...team,
            justification: explanations.get(team.teamNumber)!,
        })),
        snapshot,
        'generated',
        numTeams,
    );
}
export async function createManualDraft(
    db: AppDatabase,
    access: TeacherAccess,
    projectId: number,
    version: 'v1' | 'v2',
    numTeams: number,
    allocation: Allocation[],
) {
    const { snapshot } = await formationInputs(db, access, projectId, {
        method: 'manual',
    });
    const ids = snapshot.inputs
        .filter((input) => !input.excluded)
        .map((input) => input.studentId);
    validateAllocation(allocation, ids, snapshot.restrictions);
    validateTeamSizes(allocation, ids.length, numTeams);
    snapshot.configuration.numTeams = numTeams;
    return persistDraft(
        db,
        access,
        projectId,
        version,
        allocation.map((team) => ({
            ...team,
            justification: 'Irakasleak hasieratik eskuz osatutako taldea.',
        })),
        snapshot,
        'manual-adjustment',
        numTeams,
    );
}
export async function adjustDraft(
    db: AppDatabase,
    access: TeacherAccess,
    projectId: number,
    draftId: number,
    allocation: Allocation[],
) {
    const { snapshot } = await formationInputs(db, access, projectId);
    const original = await db.query.teamDrafts.findFirst({
        where: eq(teamDrafts.id, draftId),
    });
    if (!original || original.projectId !== projectId)
        throw new InputError('Zirriborroa ez da existitzen.', 404);
    const current = await db.query.teams.findFirst({
        where: and(
            eq(teams.projectId, projectId),
            eq(teams.algorithmVersion, original.algorithmVersion),
        ),
    });
    if (current?.draftId !== draftId)
        throw new InputError(
            'Zirriborroa aldatu da. Kargatu orria berriro.',
            409,
        );
    const actualIds = snapshot.inputs
        .filter((input) => !input.excluded)
        .map((input) => input.studentId);
    validateAllocation(allocation, actualIds, snapshot.restrictions);
    if (
        original.inputSnapshot?.method &&
        original.inputSnapshot.method !== 'survey'
    )
        validateTeamSizes(
            allocation,
            actualIds.length,
            original.inputSnapshot.configuration.numTeams!,
        );
    if (
        original.inputSnapshot &&
        (original.inputSnapshot.inputs.filter((input) => !input.excluded)
            .length !== actualIds.length ||
            original.inputSnapshot.inputs
                .filter((input) => !input.excluded)
                .some((input) => !actualIds.includes(input.studentId)))
    )
        throw new InputError(
            'Parte-hartzaileak aldatu dira. Sortu zirriborro berria.',
            409,
        );
    const inputs = original.inputSnapshot
        ? { ...original.inputSnapshot, restrictions: snapshot.restrictions }
        : snapshot;
    return persistDraft(
        db,
        access,
        projectId,
        original.algorithmVersion,
        allocation.map((team) => ({
            ...team,
            justification: 'Irakasleak eskuz egokitutako esleipena.',
        })),
        inputs,
        'manual-adjustment',
    );
}
export async function confirmDraft(
    db: AppDatabase,
    access: TeacherAccess,
    projectId: number,
    draftId: number,
) {
    return db.transaction(async (tx) => {
        const { snapshot } = await formationInputs(
            tx,
            await teachingAccess(tx, access.actor),
            projectId,
        );
        const draft = await tx.query.teamDrafts.findFirst({
            where: eq(teamDrafts.id, draftId),
        });
        if (!draft || draft.projectId !== projectId || !draft.inputSnapshot)
            throw new InputError(
                'Zirriborroaren sarrerak erregistratu behar dira. Berriro sortu edo egokitu lehenago.',
                409,
            );
        const current = await tx.query.teams.findFirst({
            where: and(
                eq(teams.projectId, projectId),
                eq(teams.algorithmVersion, draft.algorithmVersion),
            ),
        });
        if (current?.draftId !== draft.id)
            throw new InputError(
                'Zirriborroa aldatu da. Kargatu orria berriro.',
                409,
            );
        validateAllocation(
            draft.allocation,
            snapshot.inputs
                .filter((input) => !input.excluded)
                .map((input) => input.studentId),
            snapshot.restrictions,
        );
        if (
            draft.inputSnapshot.method &&
            draft.inputSnapshot.method !== 'survey'
        )
            validateTeamSizes(
                draft.allocation,
                snapshot.inputs.filter((input) => !input.excluded).length,
                draft.inputSnapshot.configuration.numTeams!,
            );
        const previous = await tx.query.confirmedAssignments.findFirst({
            where: eq(confirmedAssignments.projectId, projectId),
            orderBy: (row, { desc }) => [desc(row.revision)],
        });
        if (previous?.draftId === draft.id) return previous;
        const date = new Date().toISOString();
        if (previous)
            await tx
                .update(confirmedAssignments)
                .set({ supersededAt: date })
                .where(eq(confirmedAssignments.id, previous.id));
        const [assignment] = await tx
            .insert(confirmedAssignments)
            .values({
                originProjectId: projectId,
                projectId,
                projectName: snapshot.projectName,
                revision: (previous?.revision ?? 0) + 1,
                draftId,
                algorithmVersion: draft.algorithmVersion,
                allocation: draft.allocation,
                inputSnapshot: {
                    ...draft.inputSnapshot,
                    confirmationRestrictions: snapshot.restrictions,
                },
                confirmedBy: access.actor.id,
                confirmedAt: date,
            })
            .returning();
        await tx.insert(assignmentMembers).values(
            draft.allocation.flatMap((team) =>
                team.studentIds.map((studentId) => ({
                    assignmentId: assignment.id,
                    studentId,
                    teamNumber: team.teamNumber,
                })),
            ),
        );
        return assignment;
    });
}
