import { and, eq, inArray, isNull, or } from 'drizzle-orm';
import {
    assessments,
    projects,
    preferenceSubmissions,
    preferenceChoices,
    studentRecords,
    enrollments,
    pairingRestrictions,
    confirmedAssignments,
    assignmentMembers,
    collaborationReports,
    classes,
} from '../../db/schema';
import type { DataSession } from './studentIdentity';
import type { AssessmentValues, PreferenceKind } from './trackingTypes';
import { knowledgeSourceLabel } from './knowledgeContext';
import { isSkillAssessmentVersion } from './skills';
import { academicPeriod } from './studentIdentity';
import {
    canReadStudent,
    isMaster,
    requireStudent,
    requireProject,
    type TeacherAccess,
} from './access';

export interface ProfileContext {
    projectId?: number;
    surveyId?: number;
    academicPeriod?: string;
    asOf?: string;
    // Teacher history view only; formation keeps the default scoped preferences.
    relationshipView?: 'latest-recorded';
}
export interface ProfileRelationship {
    source: number;
    target: number;
    peerName: string;
    kind: PreferenceKind | 'restriction';
    submittedAt: string | null;
    sourceLabel: string;
    contextKey?: string;
    scope: 'period' | 'project';
    incoming: boolean;
    accessible: boolean;
    reviewAt?: string;
}
const timestamp = (value: string | null) =>
    value
        ? Date.parse(value.replace(' ', 'T') + (value.includes('T') ? '' : 'Z'))
        : -Infinity;
const latest = <T extends { id: number; submittedAt: string | null }>(
    rows: T[],
) =>
    rows
        .slice()
        .sort(
            (a, b) =>
                timestamp(b.submittedAt) - timestamp(a.submittedAt) ||
                b.id - a.id,
        )[0];
const activeAt = (withdrawnAt: string | null, asOf?: string) =>
    !withdrawnAt ||
    Boolean(
        asOf && timestamp(withdrawnAt) > Date.parse(`${asOf}T23:59:59.999Z`),
    );
const before = (date: string | null, asOf?: string) =>
    !asOf ||
    (date !== null && timestamp(date) <= Date.parse(`${asOf}T23:59:59.999Z`));
export const emptyAssessment = (): AssessmentValues => ({
    skillsNarrative: {},
    skillsTechnical: {},
    skillsManagement: {},
    skillsSoft: {},
});

type Submission = Omit<
    typeof preferenceSubmissions.$inferSelect,
    'rawLegacyData'
>;
type Assessment = Omit<typeof assessments.$inferSelect, 'rawLegacyData'>;
const kinds = ['comfort', 'preferWith', 'preferAvoid'] as const;

function groupBy<T>(rows: T[], key: (row: T) => number) {
    const groups = new Map<number, T[]>();
    for (const row of rows) {
        const id = key(row);
        const group = groups.get(id) ?? [];
        group.push(row);
        groups.set(id, group);
    }
    return groups;
}

function selectPreference(
    submissions: Submission[],
    period: string,
    context: ProfileContext,
    kind?: PreferenceKind,
    historical = false,
) {
    const candidates = kind
        ? submissions.filter((row) => row.askedKinds.includes(kind))
        : submissions;
    if (context.surveyId)
        return latest(
            candidates.filter((row) => row.surveyId === context.surveyId),
        );
    if (historical && !context.projectId) return latest(candidates);
    const project = context.projectId
        ? latest(
              candidates.filter(
                  (row) =>
                      row.scope === 'project' &&
                      row.projectId === context.projectId,
              ),
          )
        : undefined;
    return (
        project ??
        latest(
            candidates.filter(
                (row) =>
                    row.scope === 'period' && row.academicPeriod === period,
            ),
        )
    );
}

function selectAssessment(history: Assessment[], context: ProfileContext) {
    const available = history.filter(
        (row) =>
            activeAt(row.withdrawnAt, context.asOf) &&
            isSkillAssessmentVersion(row.questionnaireVersion) &&
            (!context.surveyId || row.surveyId === context.surveyId),
    );
    const local =
        context.projectId && !context.surveyId
            ? latest(
                  available.filter(
                      (row) => row.projectId === context.projectId,
                  ),
              )
            : undefined;
    return local ?? latest(available);
}

function assessmentValues(
    assessment?: Assessment,
    projectId?: number,
): AssessmentValues {
    const values = assessment
        ? structuredClone(assessment.data)
        : emptyAssessment();
    // Motivation answers belong to the selected source project.
    if (!projectId || assessment?.projectId !== projectId)
        delete values.skillsSoft.motivation;
    return values;
}

export function loadFormationPeople(
    db: DataSession,
    access: TeacherAccess,
    studentIds: number[],
) {
    for (const id of studentIds) requireStudent(access, id);
    if (!studentIds.length) return [];
    return db.query.studentRecords.findMany({
        where: inArray(studentRecords.id, studentIds),
        columns: {
            id: true,
            needsReview: true,
            termTimeTown: true,
            termTimeTownSource: true,
            termTimeTownUpdatedAt: true,
        },
    });
}

// Formation uses the same dated knowledge selection as reports without loading report history.
export async function loadFormationProfiles(
    db: DataSession,
    access: TeacherAccess,
    studentIds: number[],
    context: {
        projectId: number;
        academicPeriod: string;
        includePreferences?: boolean;
    },
) {
    requireProject(access, context.projectId);
    if (!studentIds.length) return new Map<number, never>();
    const includePreferences = context.includePreferences !== false;
    const scope = and(
        inArray(preferenceSubmissions.studentId, studentIds),
        eq(preferenceSubmissions.complete, true),
        or(
            isNull(preferenceSubmissions.withdrawnAt),
            eq(preferenceSubmissions.withdrawnAt, ''),
        ),
        or(
            and(
                eq(preferenceSubmissions.scope, 'project'),
                eq(preferenceSubmissions.projectId, context.projectId),
            ),
            and(
                eq(preferenceSubmissions.scope, 'period'),
                eq(
                    preferenceSubmissions.academicPeriod,
                    context.academicPeriod,
                ),
            ),
        ),
    );
    const [people, assessmentRows, submissions, choices] = await Promise.all([
        loadFormationPeople(db, access, studentIds),
        db.query.assessments.findMany({
            columns: { rawLegacyData: false },
            where: and(
                inArray(assessments.studentId, studentIds),
                or(
                    isNull(assessments.withdrawnAt),
                    eq(assessments.withdrawnAt, ''),
                ),
            ),
        }),
        includePreferences
            ? db.query.preferenceSubmissions.findMany({
                  columns: { rawLegacyData: false },
                  where: scope,
              })
            : [],
        includePreferences
            ? db.query.preferenceChoices.findMany({
                  columns: {
                      kind: true,
                      targetStudentId: true,
                      submissionId: true,
                  },
                  where: and(
                      inArray(preferenceChoices.targetStudentId, studentIds),
                      inArray(
                          preferenceChoices.submissionId,
                          db
                              .select({ id: preferenceSubmissions.id })
                              .from(preferenceSubmissions)
                              .where(scope),
                      ),
                  ),
              })
            : [],
    ]);
    const assessmentsByStudent = groupBy(
        assessmentRows,
        (row) => row.studentId,
    );
    const submissionsByStudent = groupBy(submissions, (row) => row.studentId);
    const choicesBySubmission = groupBy(choices, (row) => row.submissionId);
    return new Map(
        people.map((person) => {
            const assessment = selectAssessment(
                assessmentsByStudent.get(person.id) ?? [],
                context,
            );
            const own = submissionsByStudent.get(person.id) ?? [];
            const pick = (kind?: PreferenceKind) =>
                selectPreference(own, context.academicPeriod, context, kind);
            const preferenceCoverage = {
                comfort: pick('comfort'),
                preferWith: pick('preferWith'),
                preferAvoid: pick('preferAvoid'),
            };
            const targets = (kind: PreferenceKind) => {
                const source = preferenceCoverage[kind];
                return source
                    ? (choicesBySubmission.get(source.id) ?? [])
                          .filter((choice) => choice.kind === kind)
                          .map((choice) => choice.targetStudentId)
                    : [];
            };
            return [
                person.id,
                {
                    person,
                    assessment,
                    values: assessmentValues(assessment, context.projectId),
                    preference: pick(),
                    preferenceCoverage,
                    preferences: {
                        comfort: targets('comfort'),
                        preferWith: targets('preferWith'),
                        preferAvoid: targets('preferAvoid'),
                    },
                    needsReview:
                        includePreferences &&
                        kinds.some((kind) => {
                            const source = preferenceCoverage[kind];
                            return (
                                !source ||
                                source.academicPeriod !==
                                    context.academicPeriod ||
                                source.scope !== 'project'
                            );
                        }),
                },
            ] as const;
        }),
    );
}

// The full profile includes history for individual student reports.
export async function loadStudentProfiles(
    db: DataSession,
    access: TeacherAccess,
    studentIds: number[],
    context: ProfileContext = {},
) {
    for (const id of studentIds) requireStudent(access, id);
    if (context.projectId) requireProject(access, context.projectId);
    if (!studentIds.length) return new Map<number, never>();
    // SQL subqueries keep related reads in the same batch without exposing an
    // inaccessible respondent's choices or waiting for their IDs in JavaScript.
    const submissionScope = and(
        or(
            inArray(preferenceSubmissions.studentId, studentIds),
            inArray(
                preferenceSubmissions.id,
                db
                    .select({ id: preferenceChoices.submissionId })
                    .from(preferenceChoices)
                    .where(
                        inArray(preferenceChoices.targetStudentId, studentIds),
                    ),
            ),
        ),
        isMaster(access)
            ? undefined
            : inArray(preferenceSubmissions.studentId, [...access.studentIds]),
    );
    const [
        people,
        assessmentRows,
        submitted,
        enrollmentRows,
        rules,
        assignmentRows,
        collaborationRows,
        choices,
        sourceProject,
    ] = await Promise.all([
        db.query.studentRecords.findMany({
            where: inArray(studentRecords.id, studentIds),
        }),
        db.query.assessments.findMany({
            columns: { rawLegacyData: false },
            where: inArray(assessments.studentId, studentIds),
        }),
        db.query.preferenceSubmissions.findMany({
            columns: { rawLegacyData: false },
            where: submissionScope,
        }),
        db
            .select({
                id: enrollments.id,
                studentId: enrollments.studentId,
                classId: enrollments.classId,
                className: enrollments.className,
                degreeName: enrollments.degreeName,
                year: enrollments.year,
                academicPeriod: enrollments.academicPeriod,
                startedAt: enrollments.startedAt,
                endedAt: enrollments.endedAt,
                source: enrollments.source,
                currentClassName: classes.name,
                currentYear: classes.year,
            })
            .from(enrollments)
            .leftJoin(classes, eq(classes.id, enrollments.classId))
            .where(inArray(enrollments.studentId, studentIds)),
        db.query.pairingRestrictions.findMany({
            where: or(
                inArray(pairingRestrictions.student1Id, studentIds),
                inArray(pairingRestrictions.student2Id, studentIds),
            ),
        }),
        db.query.confirmedAssignments.findMany({
            columns: {
                id: true,
                projectId: true,
                projectName: true,
                revision: true,
                confirmedAt: true,
                supersededAt: true,
                allocation: true,
            },
            where: inArray(
                confirmedAssignments.id,
                db
                    .select({ id: assignmentMembers.assignmentId })
                    .from(assignmentMembers)
                    .where(inArray(assignmentMembers.studentId, studentIds)),
            ),
        }),
        db.query.collaborationReports.findMany({
            where: or(
                inArray(collaborationReports.respondentId, studentIds),
                inArray(collaborationReports.peerId, studentIds),
            ),
        }),
        db.query.preferenceChoices.findMany({
            where: inArray(
                preferenceChoices.submissionId,
                db
                    .select({ id: preferenceSubmissions.id })
                    .from(preferenceSubmissions)
                    .where(submissionScope),
            ),
        }),
        context.projectId && !context.academicPeriod
            ? db.query.projects.findFirst({
                  where: eq(projects.id, context.projectId),
              })
            : undefined,
    ]);
    const period =
        context.academicPeriod ||
        sourceProject?.academicPeriod ||
        academicPeriod(context.asOf ? new Date(context.asOf) : new Date());
    const visibleSubmissions = submitted.filter((row) =>
        canReadStudent(access, row.studentId),
    );
    const submissions = visibleSubmissions.filter(
        (row) =>
            row.complete &&
            canReadStudent(access, row.studentId) &&
            activeAt(row.withdrawnAt, context.asOf) &&
            before(row.submittedAt, context.asOf),
    );
    const submissionsByStudent = groupBy(submissions, (row) => row.studentId);
    const assessmentsByStudent = groupBy(
        assessmentRows,
        (row) => row.studentId,
    );
    const choicesBySubmission = groupBy(choices, (row) => row.submissionId);
    const pickPreference = (
        id: number,
        kind?: PreferenceKind,
        historical = false,
    ) =>
        selectPreference(
            submissionsByStudent.get(id) ?? [],
            period,
            context,
            kind,
            historical,
        );
    const applicable = new Map<number, Submission>();
    const shown = new Map<number, Submission>();
    const shownKinds = new Map<string, Submission>();
    for (const id of submissionsByStudent.keys()) {
        const selected = pickPreference(id);
        if (selected) applicable.set(id, selected);
        const recorded = pickPreference(
            id,
            undefined,
            context.relationshipView === 'latest-recorded',
        );
        if (recorded) shown.set(id, recorded);
        for (const kind of kinds) {
            const choice = pickPreference(
                id,
                kind,
                context.relationshipView === 'latest-recorded',
            );
            if (choice) shownKinds.set(`${id}:${kind}`, choice);
        }
    }
    const reported = collaborationRows.filter(
        (row) =>
            canReadStudent(access, row.respondentId) &&
            before(row.submittedAt, context.asOf) &&
            (!context.surveyId || row.surveyId === context.surveyId) &&
            (!context.projectId || row.projectId === context.projectId),
    );
    const peerIds = new Set(choices.map((row) => row.targetStudentId));
    for (const row of submissions) peerIds.add(row.studentId);
    for (const row of reported) {
        peerIds.add(row.respondentId);
        peerIds.add(row.peerId);
    }
    for (const row of rules) {
        peerIds.add(row.student1Id);
        peerIds.add(row.student2Id);
    }
    for (const row of assignmentRows)
        for (const team of row.allocation)
            for (const id of team.studentIds) peerIds.add(id);
    const names = new Map(people.map(({ id, name }) => [id, name]));
    const otherIds = [...peerIds].filter(
        (id) => !names.has(id) && canReadStudent(access, id),
    );
    if (otherIds.length) {
        const peers = await db.query.studentRecords.findMany({
            where: inArray(studentRecords.id, otherIds),
            columns: { id: true, name: true },
        });
        for (const { id, name } of peers) names.set(id, name);
    }
    const submissionById = new Map(submissions.map((row) => [row.id, row]));
    const activeRules = rules.filter(
        (row) =>
            activeAt(row.withdrawnAt, context.asOf) &&
            before(row.createdAt, context.asOf) &&
            (row.scope === 'period'
                ? row.academicPeriod === period
                : Boolean(
                      context.projectId && row.projectId === context.projectId,
                  )),
    );
    return new Map(
        people.map((person) => {
            const history = (assessmentsByStudent.get(person.id) ?? [])
                .filter((row) => before(row.submittedAt, context.asOf))
                .sort(
                    (a, b) =>
                        timestamp(b.submittedAt) - timestamp(a.submittedAt) ||
                        b.id - a.id,
                );
            const assessment = selectAssessment(history, context);
            const values = assessmentValues(assessment, context.projectId);
            const preference = applicable.get(person.id);
            const relationships: ProfileRelationship[] = [];
            for (const choice of choices) {
                const source = submissionById.get(choice.submissionId);
                if (!source) continue;
                if (
                    shownKinds.get(`${source.studentId}:${choice.kind}`)?.id !==
                    source.id
                )
                    continue;
                if (
                    source.studentId !== person.id &&
                    choice.targetStudentId !== person.id
                )
                    continue;
                const incoming = source.studentId !== person.id;
                const peerId = incoming
                    ? source.studentId
                    : choice.targetStudentId;
                relationships.push({
                    source: source.studentId,
                    target: choice.targetStudentId,
                    peerName: names.get(peerId) ?? 'Beste klase bateko ikaslea',
                    accessible: names.has(peerId),
                    incoming,
                    kind: choice.kind,
                    submittedAt: source.submittedAt,
                    sourceLabel: knowledgeSourceLabel(source),
                    contextKey: source.surveyId
                        ? `${source.academicPeriod}:survey:${source.surveyId}`
                        : source.projectId && source.scope === 'project'
                          ? `${source.academicPeriod}:project:${source.projectId}`
                          : source.scope === 'period' &&
                              source.academicPeriod !== 'legacy'
                            ? `${source.academicPeriod}:period`
                            : `submission:${source.id}`,
                    scope: source.scope,
                });
            }
            const restrictions = activeRules
                .filter(
                    (row) =>
                        row.student1Id === person.id ||
                        row.student2Id === person.id,
                )
                .map((row) => ({
                    ...row,
                    reason:
                        isMaster(access) || row.createdBy === access.actor.id
                            ? row.reason
                            : null,
                }));
            for (const rule of restrictions) {
                const target =
                    rule.student1Id === person.id
                        ? rule.student2Id
                        : rule.student1Id;
                relationships.push({
                    source: person.id,
                    target,
                    peerName: names.get(target) ?? 'Beste klase bateko ikaslea',
                    accessible: names.has(target),
                    incoming: false,
                    kind: 'restriction',
                    submittedAt: rule.createdAt,
                    sourceLabel: 'Irakaslearen derrigorrezko murrizketa',
                    scope: rule.scope,
                    reviewAt: rule.reviewAt,
                });
            }
            const assignmentHistory = assignmentRows
                .filter(
                    (row) =>
                        before(row.confirmedAt, context.asOf) &&
                        row.allocation.some((team) =>
                            team.studentIds.includes(person.id),
                        ),
                )
                .map((row) => {
                    const team = row.allocation.find((team) =>
                        team.studentIds.includes(person.id),
                    )!;
                    return {
                        id: row.id,
                        projectId: row.projectId,
                        projectName: row.projectName,
                        revision: row.revision,
                        confirmedAt: row.confirmedAt,
                        endedAt: row.supersededAt,
                        teamNumber: team.teamNumber,
                        peers: team.studentIds
                            .filter((id) => id !== person.id)
                            .map((id) => ({
                                id: names.has(id) ? id : null,
                                name:
                                    names.get(id) ??
                                    'Beste klase bateko ikaslea',
                            })),
                    };
                })
                .sort(
                    (a, b) =>
                        timestamp(b.confirmedAt) - timestamp(a.confirmedAt),
                );
            const preferenceHistory = visibleSubmissions
                .filter(
                    (row) =>
                        row.studentId === person.id &&
                        before(row.submittedAt, context.asOf),
                )
                .map((row) => ({
                    ...row,
                    choices: (choicesBySubmission.get(row.id) ?? []).map(
                        (choice) => ({
                            kind: choice.kind,
                            targetStudentId: names.has(choice.targetStudentId)
                                ? choice.targetStudentId
                                : null,
                            name:
                                names.get(choice.targetStudentId) ??
                                'Beste klase bateko ikaslea',
                        }),
                    ),
                }));
            return [
                person.id,
                {
                    person,
                    period,
                    assessment,
                    values,
                    assessmentHistory: history,
                    preference,
                    relationshipPreference: shown.get(person.id),
                    preferenceCoverage: Object.fromEntries(
                        kinds.map((kind) => [
                            kind,
                            shownKinds.get(`${person.id}:${kind}`) ?? null,
                        ]),
                    ) as Record<PreferenceKind, Submission | null>,
                    collaborations: reported
                        .sort(
                            (a, b) =>
                                timestamp(b.submittedAt) -
                                    timestamp(a.submittedAt) || b.id - a.id,
                        )
                        .filter(
                            (row) =>
                                row.respondentId === person.id ||
                                row.peerId === person.id,
                        )
                        .map((row) => {
                            const incoming = row.respondentId !== person.id;
                            const peerId = incoming
                                ? row.respondentId
                                : row.peerId;
                            return {
                                ...row,
                                incoming,
                                peerId: names.has(peerId) ? peerId : null,
                                peerName:
                                    names.get(peerId) ??
                                    'Beste klase bateko ikaslea',
                            };
                        }),
                    preferenceHistory,
                    relationships,
                    restrictions,
                    enrollments: enrollmentRows.filter(
                        (row) => row.studentId === person.id,
                    ),
                    assignments: assignmentHistory,
                    needsReview:
                        !context.surveyId &&
                        kinds.some((kind) => {
                            const source = pickPreference(person.id, kind);
                            return (
                                !source ||
                                source.academicPeriod !== period ||
                                Boolean(
                                    context.projectId &&
                                    source.scope !== 'project',
                                )
                            );
                        }),
                },
            ];
        }),
    );
}
export type StudentProfile =
    ReturnType<typeof loadStudentProfiles> extends Promise<
        Map<number, infer Profile>
    >
        ? Profile
        : never;
