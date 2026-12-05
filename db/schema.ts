import type { ReflectionAssignment } from '../src/lib/reflectionQuestionnaire';
import type { ProjectSurveySettings } from '../src/lib/projectQuestionnaires';
import type {
    AssessmentValues,
    EntryProvenance,
    Allocation,
    FormationSnapshot,
    HistoryMode,
    PreferenceKind,
    ClassGroupAudience,
} from '../src/lib/trackingTypes';
import type { Skills } from '../src/lib/skills';
import type {
    Question,
    QuestionAnswers,
    SurveyAudienceSnapshot,
} from '../src/lib/questionnaires';
import {
    sqliteTable,
    text,
    integer,
    unique,
    index,
    uniqueIndex,
    check,
} from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

/** A degree's optional specialty (e.g. Sormena, a Magisterio mention) and the years that have it. */
export type DegreeSpecialty = { key: string; label: string; years: number[] };
/** A degree's own professional competence; soft skills stay shared by every degree. */
export type DegreeCompetence = {
    key: string;
    area: 'narrative' | 'technical' | 'management';
    label: { eu: string; en: string };
    explanation: { eu: string; en: string };
};
export const degrees = sqliteTable('degrees', {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull().unique(),
    createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`),
    specialties: text('specialties', { mode: 'json' }).$type<
        DegreeSpecialty[]
    >(),
    /** Null keeps the standard audiovisual competences. */
    competences: text('competences', { mode: 'json' }).$type<
        DegreeCompetence[]
    >(),
});

export const classes = sqliteTable(
    'classes',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        name: text('name').notNull(),
        year: integer('year').notNull(),
        capacity: integer('capacity').notNull().default(50),
        createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`),
        degreeId: integer('degree_id').references(() => degrees.id, {
            onDelete: 'cascade',
        }),
    },
    (table) => [
        unique('classes_degree_name_unique').on(table.degreeId, table.name),
    ],
);

export const studentRecords = sqliteTable(
    'student_records',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        name: text('name').notNull(),
        email: text('email'),
        termTimeTown: text('term_time_town'),
        termTimeTownSource: text('term_time_town_source')
            .$type<'unknown' | 'roster' | 'teacher'>()
            .notNull()
            .default('unknown'),
        termTimeTownUpdatedAt: text('term_time_town_updated_at'),
        createdBy: integer('created_by').references(() => users.id, {
            onDelete: 'set null',
        }),
        needsReview: integer('needs_review', { mode: 'boolean' })
            .notNull()
            .default(false),
        createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`),
    },
    (table) => [index('student_records_created_by').on(table.createdBy)],
);

export const studentEmails = sqliteTable(
    'student_emails',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        studentId: integer('student_id')
            .notNull()
            .references(() => studentRecords.id, { onDelete: 'restrict' }),
        email: text('email').notNull(),
        source: text('source').notNull(),
        createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`),
    },
    (table) => [
        unique('student_email_alias_unique').on(table.studentId, table.email),
        index('student_email_lookup').on(table.email),
    ],
);

export const classMembers = sqliteTable(
    'class_members',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        studentRecordId: integer('student_record_id').references(
            () => studentRecords.id,
            { onDelete: 'restrict' },
        ),
        notesAuthorId: integer('notes_author_id').references(() => users.id, {
            onDelete: 'set null',
        }),
        classId: integer('class_id')
            .notNull()
            .references(() => classes.id, { onDelete: 'cascade' }),
        name: text('name').notNull(),
        email: text('email'),
        /** A key from the degree's specialties, e.g. 'sormena'. */
        division: text('division'),
        createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`),
        nationalId: text('national_id'),
        tutor: text('tutor'),
        town: text('town'),
        academicStatus: text('academic_status'),
        erasmus: text('erasmus'),
        dual: text('dual'),
        notes: text('notes'),
    },
    (table) => [
        index('class_members_class_id').on(table.classId),
        index('class_members_student_record_id').on(table.studentRecordId),
    ],
);

export const projects = sqliteTable(
    'projects',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        name: text('name').notNull(),
        description: text('description'),
        audienceSnapshot: text('audience_snapshot', {
            mode: 'json',
        }).$type<ClassGroupAudience>(),
        numTeams: integer('num_teams'),
        targetTeamSize: integer('target_team_size'),
        projectType: text('project_type')
            .$type<'narrative' | 'technical' | 'management' | 'balanced'>()
            .notNull(),
        createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`),
        status: text('status')
            .$type<'setup' | 'active' | 'completed' | 'archived'>()
            .default('setup'),
        ownerId: integer('owner_id').references(() => users.id, {
            onDelete: 'set null',
        }),
        academicPeriod: text('academic_period'),
        collectionYear: integer('collection_year'),
        historyMode: text('history_mode')
            .$type<HistoryMode>()
            .notNull()
            .default('balanced'),
        archivedAt: text('archived_at'),
        statusBeforeArchive: text('status_before_archive').$type<
            'setup' | 'active' | 'completed'
        >(),
        adminEmail: text('admin_email'),
        accessCode: text('access_code').unique(),
        surveySettings: text('survey_settings', {
            mode: 'json',
        }).$type<ProjectSurveySettings>(),
    },
    (table) => [index('projects_owner_id').on(table.ownerId)],
);

export const classGroups = sqliteTable(
    'class_groups',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        classId: integer('class_id').references(() => classes.id, {
            onDelete: 'set null',
        }),
        className: text('class_name').notNull(),
        name: text('name').notNull(),
        moduleName: text('module_name').notNull(),
        sourceAssignmentId: integer('source_assignment_id').references(
            () => confirmedAssignments.id,
            { onDelete: 'restrict' },
        ),
        createdBy: integer('created_by')
            .notNull()
            .references(() => users.id, { onDelete: 'restrict' }),
        createdAt: text('created_at').notNull(),
        archivedAt: text('archived_at'),
    },
    (table) => [
        uniqueIndex('active_class_group_name')
            .on(table.classId, table.moduleName, table.name)
            .where(sql`${table.archivedAt} IS NULL`),
    ],
);

export const classGroupMembers = sqliteTable(
    'class_group_members',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        groupId: integer('group_id')
            .notNull()
            .references(() => classGroups.id, { onDelete: 'restrict' }),
        studentId: integer('student_id')
            .notNull()
            .references(() => studentRecords.id, { onDelete: 'restrict' }),
        joinedAt: text('joined_at').notNull(),
        leftAt: text('left_at'),
        addedBy: integer('added_by')
            .notNull()
            .references(() => users.id, { onDelete: 'restrict' }),
        source: text('source')
            .$type<'manual' | 'confirmed-assignment'>()
            .notNull(),
    },
    (table) => [
        uniqueIndex('active_group_membership')
            .on(table.groupId, table.studentId)
            .where(sql`${table.leftAt} IS NULL`),
        index('class_group_members_student_id').on(table.studentId),
    ],
);

// Minimal provenance for retained student history after the working project is deleted.
export const deletedProjectSources = sqliteTable('deleted_project_sources', {
    id: integer('id').primaryKey(),
    name: text('name').notNull(),
    audienceSnapshot: text('audience_snapshot', {
        mode: 'json',
    }).$type<ClassGroupAudience>(),
    projectType: text('project_type').notNull(),
    academicPeriod: text('academic_period'),
    collectionYear: integer('collection_year'),
    createdAt: text('created_at'),
    deletedAt: text('deleted_at').notNull(),
    deletedBy: integer('deleted_by')
        .notNull()
        .references(() => users.id, { onDelete: 'restrict' }),
    retainedRecords: text('retained_records', { mode: 'json' })
        .$type<{
            assessmentIds: number[];
            preferenceSubmissionIds: number[];
            requestIds: number[];
            restrictionIds: number[];
            draftIds: number[];
            assignmentIds: number[];
            surveyCollectionIds?: number[];
            reviewIds: number[];
        }>()
        .notNull(),
});

// The legacy SQL name stores project participants, not persistent student identity.
export const students = sqliteTable(
    'students',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        studentRecordId: integer('student_record_id').references(
            () => studentRecords.id,
            { onDelete: 'restrict' },
        ),
        projectId: integer('project_id').references(() => projects.id, {
            onDelete: 'cascade',
        }),
        name: text('name').notNull(),
        email: text('email'),
        hasCompleted: integer('has_completed', { mode: 'boolean' }).default(
            false,
        ),
        isExcluded: integer('is_excluded', { mode: 'boolean' }).default(false),
    },
    (table) => [
        index('students_project_id').on(table.projectId),
        index('students_student_record_id').on(table.studentRecordId),
    ],
);

export const responses = sqliteTable(
    'responses',
    {
        entryProvenance: text('entry_provenance', {
            mode: 'json',
        }).$type<EntryProvenance>(),
        id: integer('id').primaryKey({ autoIncrement: true }),
        studentId: integer('student_id').references(() => students.id, {
            onDelete: 'cascade',
        }),
        projectId: integer('project_id').references(() => projects.id, {
            onDelete: 'cascade',
        }),
        skillsNarrative: text('skills_narrative', { mode: 'json' })
            .$type<Skills['skillsNarrative']>()
            .notNull(),
        skillsTechnical: text('skills_technical', { mode: 'json' })
            .$type<Skills['skillsTechnical']>()
            .notNull(),
        skillsManagement: text('skills_management', { mode: 'json' })
            .$type<Skills['skillsManagement']>()
            .notNull(),
        skillsSoft: text('skills_soft', { mode: 'json' })
            .$type<Skills['skillsSoft']>()
            .notNull(),
        preferWith: text('prefer_with', { mode: 'json' })
            .$type<number[]>()
            .notNull(),
        preferAvoid: text('prefer_avoid', { mode: 'json' })
            .$type<number[]>()
            .notNull(),
        comfort: text('comfort', { mode: 'json' }).$type<number[]>().notNull(),
        completedAt: text('completed_at').default(sql`CURRENT_TIMESTAMP`),
    },
    (table) => [
        index('responses_project_id').on(table.projectId),
        index('responses_student_id').on(table.studentId),
    ],
);

export const teams = sqliteTable(
    'teams',
    {
        draftId: integer('draft_id').references(() => teamDrafts.id, {
            onDelete: 'set null',
        }),
        id: integer('id').primaryKey({ autoIncrement: true }),
        projectId: integer('project_id').references(() => projects.id, {
            onDelete: 'cascade',
        }),
        teamNumber: integer('team_number').notNull(),
        memberIds: text('member_ids', { mode: 'json' })
            .$type<number[]>()
            .notNull(),
        justification: text('justification').notNull(),
        algorithmVersion: text('algorithm_version').default('v2'),
        createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`),
    },
    (table) => [
        index('teams_project_id').on(table.projectId),
        index('teams_draft_id').on(table.draftId),
    ],
);

export const teamHistory = sqliteTable(
    'team_history',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        projectId: integer('project_id').references(() => projects.id, {
            onDelete: 'cascade',
        }),
        student1Id: integer('student1_id').notNull(),
        student2Id: integer('student2_id').notNull(),
    },
    (table) => [index('team_history_project_id').on(table.projectId)],
);

/** Manual swaps a teacher made between two teams, kept as the project's change history. */
export const teamChanges = sqliteTable(
    'team_changes',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        projectId: integer('project_id')
            .notNull()
            .references(() => projects.id, { onDelete: 'cascade' }),
        /** Student records and names as they were at the time of the swap. */
        firstStudentId: integer('first_student_id').notNull(),
        firstName: text('first_name').notNull(),
        firstTeam: integer('first_team').notNull(),
        secondStudentId: integer('second_student_id').notNull(),
        secondName: text('second_name').notNull(),
        secondTeam: integer('second_team').notNull(),
        /** Confirmed revision the swap produced; null when only the draft changed. */
        revision: integer('revision'),
        changedBy: integer('changed_by').references(() => users.id, {
            onDelete: 'set null',
        }),
        changedAt: text('changed_at').notNull(),
        /** Set when the teacher undid the swap; the entry stays in the history. */
        undoneAt: text('undone_at'),
        undoneBy: integer('undone_by').references(() => users.id, {
            onDelete: 'set null',
        }),
    },
    (table) => [index('team_changes_project_id').on(table.projectId)],
);

export const users = sqliteTable('users', {
    id: integer('id').primaryKey({ autoIncrement: true }),
    username: text('username').notNull().unique(),
    hashedPassword: text('hashed_password').notNull(),
    role: text('role').$type<'master' | 'admin'>().notNull().default('admin'),
    fullName: text('full_name'),
    email: text('email'),
    createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`),
});

// Self-registrations wait here, outside `users`, until an administrator decides.
export const accountRequests = sqliteTable('account_requests', {
    id: integer('id').primaryKey({ autoIncrement: true }),
    username: text('username').notNull(),
    fullName: text('full_name').notNull(),
    email: text('email').notNull(),
    /** Cleared once the request is decided. */
    hashedPassword: text('hashed_password'),
    message: text('message'),
    createdAt: text('created_at').notNull(),
    decidedAt: text('decided_at'),
    decidedBy: integer('decided_by').references(() => users.id, {
        onDelete: 'set null',
    }),
    outcome: text('outcome').$type<'approved' | 'rejected'>(),
    userId: integer('user_id').references(() => users.id, {
        onDelete: 'set null',
    }),
});

export const enrollments = sqliteTable(
    'enrollments',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        studentId: integer('student_id')
            .notNull()
            .references(() => studentRecords.id, { onDelete: 'restrict' }),
        classId: integer('class_id').references(() => classes.id, {
            onDelete: 'set null',
        }),
        className: text('class_name').notNull(),
        degreeName: text('degree_name'),
        year: integer('year').notNull(),
        academicPeriod: text('academic_period').notNull(),
        startedAt: text('started_at'),
        endedAt: text('ended_at'),
        source: text('source').notNull(),
        rosterSnapshot: text('roster_snapshot', { mode: 'json' }).$type<
            Record<string, unknown>
        >(),
    },
    (table) => [
        index('enrollment_student_current').on(table.studentId, table.endedAt),
        index('enrollment_class_current').on(table.classId, table.endedAt),
    ],
);

export const teacherResponsibilities = sqliteTable(
    'teacher_responsibilities',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        userId: integer('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        degreeId: integer('degree_id').references(() => degrees.id, {
            onDelete: 'cascade',
        }),
        classId: integer('class_id').references(() => classes.id, {
            onDelete: 'cascade',
        }),
    },
    (table) => [
        unique('teacher_degree_unique').on(table.userId, table.degreeId),
        unique('teacher_class_unique').on(table.userId, table.classId),
        check(
            'one_responsibility_scope',
            sql`(${table.degreeId} IS NULL) <> (${table.classId} IS NULL)`,
        ),
    ],
);

export const updateRequests = sqliteTable(
    'update_requests',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        studentId: integer('student_id')
            .notNull()
            .references(() => studentRecords.id, { onDelete: 'restrict' }),
        issuedBy: integer('issued_by').references(() => users.id, {
            onDelete: 'set null',
        }),
        projectId: integer('project_id').references(() => projects.id, {
            onDelete: 'set null',
        }),
        participantId: integer('participant_id').references(() => students.id, {
            onDelete: 'set null',
        }),
        classId: integer('class_id').references(() => classes.id, {
            onDelete: 'set null',
        }),
        scope: text('scope').$type<'project' | 'period' | 'survey'>().notNull(),
        surveyId: integer('survey_id').references(() => surveyCollections.id, {
            onDelete: 'set null',
        }),
        academicPeriod: text('academic_period').notNull(),
        assessmentAsked: integer('assessment_asked', {
            mode: 'boolean',
        }).notNull(),
        preferencesAsked: integer('preferences_asked', {
            mode: 'boolean',
        }).notNull(),
        tokenHash: text('token_hash').notNull().unique(),
        createdAt: text('created_at').notNull(),
        expiresAt: text('expires_at').notNull(),
        consumedAt: text('consumed_at'),
        revokedAt: text('revoked_at'),
    },
    (table) => [
        index('update_requests_project_id').on(table.projectId),
        index('update_requests_survey_id').on(table.surveyId),
    ],
);

export const assessments = sqliteTable(
    'assessments',
    {
        entryProvenance: text('entry_provenance', {
            mode: 'json',
        }).$type<EntryProvenance>(),
        id: integer('id').primaryKey({ autoIncrement: true }),
        studentId: integer('student_id')
            .notNull()
            .references(() => studentRecords.id, { onDelete: 'restrict' }),
        data: text('data', { mode: 'json' })
            .$type<AssessmentValues>()
            .notNull(),
        surveyId: integer('survey_id').references(() => surveyCollections.id, {
            onDelete: 'set null',
        }),
        questionnaireVersion: text('questionnaire_version')
            .notNull()
            .default('skills-v1'),
        source: text('source')
            .$type<
                | 'legacy-survey'
                | 'project-survey'
                | 'independent-update'
                | 'demo'
                | 'survey-collection'
            >()
            .notNull(),
        projectId: integer('project_id').references(() => projects.id, {
            onDelete: 'set null',
        }),
        projectName: text('project_name'),
        academicPeriod: text('academic_period').notNull(),
        collectionYear: integer('collection_year'),
        requestId: integer('request_id').references(() => updateRequests.id, {
            onDelete: 'set null',
        }),
        legacyResponseId: integer('legacy_response_id').unique(),
        legacyParticipantId: integer('legacy_participant_id'),
        rawLegacyData: text('raw_legacy_data', { mode: 'json' }).$type<
            Record<string, unknown>
        >(),
        submittedAt: text('submitted_at'),
        withdrawnAt: text('withdrawn_at'),
    },
    (table) => [
        index('assessment_student_date').on(table.studentId, table.submittedAt),
        index('assessments_project_id').on(table.projectId),
        index('assessments_survey_id').on(table.surveyId),
    ],
);

export const preferenceSubmissions = sqliteTable(
    'preference_submissions',
    {
        entryProvenance: text('entry_provenance', {
            mode: 'json',
        }).$type<EntryProvenance>(),
        surveyId: integer('survey_id').references(() => surveyCollections.id, {
            onDelete: 'set null',
        }),
        questionnaireVersion: text('questionnaire_version')
            .notNull()
            .default('skills-v1'),
        askedKinds: text('asked_kinds', { mode: 'json' })
            .$type<PreferenceKind[]>()
            .notNull()
            .default(['comfort', 'preferWith', 'preferAvoid']),
        complete: integer('complete', { mode: 'boolean' })
            .notNull()
            .default(true),
        id: integer('id').primaryKey({ autoIncrement: true }),
        studentId: integer('student_id')
            .notNull()
            .references(() => studentRecords.id, { onDelete: 'restrict' }),
        scope: text('scope').$type<'project' | 'period'>().notNull(),
        academicPeriod: text('academic_period').notNull(),
        collectionYear: integer('collection_year'),
        projectId: integer('project_id').references(() => projects.id, {
            onDelete: 'set null',
        }),
        projectName: text('project_name'),
        source: text('source')
            .$type<
                | 'legacy-survey'
                | 'project-survey'
                | 'independent-update'
                | 'demo'
                | 'survey-collection'
            >()
            .notNull(),
        requestId: integer('request_id').references(() => updateRequests.id, {
            onDelete: 'set null',
        }),
        legacyResponseId: integer('legacy_response_id').unique(),
        legacyParticipantId: integer('legacy_participant_id'),
        rawLegacyData: text('raw_legacy_data', { mode: 'json' }).$type<
            Record<string, unknown>
        >(),
        unresolvedTargets: text('unresolved_targets', { mode: 'json' })
            .$type<number[]>()
            .notNull()
            .default([]),
        submittedAt: text('submitted_at'),
        withdrawnAt: text('withdrawn_at'),
    },
    (table) => [
        index('preferences_student_scope_date').on(
            table.studentId,
            table.scope,
            table.submittedAt,
        ),
        index('preference_submissions_project_id').on(table.projectId),
        index('preference_submissions_survey_id').on(table.surveyId),
    ],
);

export const preferenceChoices = sqliteTable(
    'preference_choices',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        submissionId: integer('submission_id')
            .notNull()
            .references(() => preferenceSubmissions.id, {
                onDelete: 'cascade',
            }),
        targetStudentId: integer('target_student_id')
            .notNull()
            .references(() => studentRecords.id, { onDelete: 'restrict' }),
        kind: text('kind').$type<PreferenceKind>().notNull(),
    },
    (table) => [
        unique('preference_choice_unique').on(
            table.submissionId,
            table.targetStudentId,
            table.kind,
        ),
    ],
);

export const pairingRestrictions = sqliteTable(
    'pairing_restrictions',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        student1Id: integer('student1_id')
            .notNull()
            .references(() => studentRecords.id, { onDelete: 'restrict' }),
        student2Id: integer('student2_id')
            .notNull()
            .references(() => studentRecords.id, { onDelete: 'restrict' }),
        createdBy: integer('created_by').references(() => users.id, {
            onDelete: 'set null',
        }),
        scope: text('scope').$type<'project' | 'period'>().notNull(),
        projectId: integer('project_id').references(() => projects.id, {
            onDelete: 'set null',
        }),
        academicPeriod: text('academic_period').notNull(),
        reason: text('reason'),
        createdAt: text('created_at').notNull(),
        reviewAt: text('review_at').notNull(),
        withdrawnAt: text('withdrawn_at'),
    },
    (table) => [
        index('pairing_restrictions_student1_id').on(table.student1Id),
        index('pairing_restrictions_student2_id').on(table.student2Id),
        index('pairing_restrictions_project_id').on(table.projectId),
    ],
);

export const teamDrafts = sqliteTable(
    'team_drafts',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        projectId: integer('project_id').references(() => projects.id, {
            onDelete: 'set null',
        }),
        projectName: text('project_name').notNull(),
        algorithmVersion: text('algorithm_version')
            .$type<'v1' | 'v2'>()
            .notNull(),
        allocation: text('allocation', { mode: 'json' })
            .$type<Allocation[]>()
            .notNull(),
        inputSnapshot: text('input_snapshot', {
            mode: 'json',
        }).$type<FormationSnapshot | null>(),
        source: text('source')
            .$type<'legacy-draft' | 'generated' | 'manual-adjustment'>()
            .notNull(),
        createdBy: integer('created_by').references(() => users.id, {
            onDelete: 'set null',
        }),
        createdAt: text('created_at').notNull(),
    },
    (table) => [index('team_drafts_project_id').on(table.projectId)],
);

export const confirmedAssignments = sqliteTable(
    'confirmed_assignments',
    {
        originProjectId: integer('origin_project_id').notNull(),
        id: integer('id').primaryKey({ autoIncrement: true }),
        projectId: integer('project_id').references(() => projects.id, {
            onDelete: 'set null',
        }),
        projectName: text('project_name').notNull(),
        revision: integer('revision').notNull(),
        draftId: integer('draft_id').references(() => teamDrafts.id, {
            onDelete: 'set null',
        }),
        algorithmVersion: text('algorithm_version')
            .$type<'v1' | 'v2'>()
            .notNull(),
        allocation: text('allocation', { mode: 'json' })
            .$type<Allocation[]>()
            .notNull(),
        inputSnapshot: text('input_snapshot', {
            mode: 'json',
        }).$type<FormationSnapshot | null>(),
        confirmedBy: integer('confirmed_by').references(() => users.id, {
            onDelete: 'set null',
        }),
        confirmedAt: text('confirmed_at').notNull(),
        supersededAt: text('superseded_at'),
    },
    (table) => [
        unique('assignment_project_revision_unique').on(
            table.projectId,
            table.revision,
        ),
    ],
);

export const assignmentMembers = sqliteTable(
    'assignment_members',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        assignmentId: integer('assignment_id')
            .notNull()
            .references(() => confirmedAssignments.id, { onDelete: 'cascade' }),
        studentId: integer('student_id')
            .notNull()
            .references(() => studentRecords.id, { onDelete: 'restrict' }),
        teamNumber: integer('team_number').notNull(),
    },
    (table) => [
        unique('assignment_student_unique').on(
            table.assignmentId,
            table.studentId,
        ),
        index('assignment_members_student_id').on(table.studentId),
    ],
);

export const identityReviews = sqliteTable(
    'identity_reviews',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        sourceType: text('source_type')
            .$type<'participant' | 'roster' | 'response'>()
            .notNull(),
        sourceId: integer('source_id').notNull(),
        provisionalStudentId: integer('provisional_student_id').references(
            () => studentRecords.id,
            { onDelete: 'restrict' },
        ),
        reason: text('reason').notNull(),
        candidates: text('candidates', { mode: 'json' })
            .$type<number[]>()
            .notNull(),
        rawSource: text('raw_source', { mode: 'json' }).$type<
            Record<string, unknown>
        >(),
        resolvedStudentId: integer('resolved_student_id').references(
            () => studentRecords.id,
            { onDelete: 'restrict' },
        ),
        resolvedBy: integer('resolved_by').references(() => users.id, {
            onDelete: 'set null',
        }),
        resolvedAt: text('resolved_at'),
    },
    (table) => [
        unique('identity_review_source_unique').on(
            table.sourceType,
            table.sourceId,
        ),
    ],
);

export const questionnaires = sqliteTable('questionnaires', {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    createdBy: integer('created_by').references(() => users.id, {
        onDelete: 'set null',
    }),
    createdAt: text('created_at').notNull(),
});
export const questionnaireVersions = sqliteTable(
    'questionnaire_versions',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        questionnaireId: integer('questionnaire_id')
            .notNull()
            .references(() => questionnaires.id, { onDelete: 'restrict' }),
        version: integer('version').notNull(),
        questions: text('questions', { mode: 'json' })
            .$type<Question[]>()
            .notNull(),
        createdAt: text('created_at').notNull(),
        createdBy: integer('created_by').references(() => users.id, {
            onDelete: 'set null',
        }),
    },
    (table) => [
        unique('questionnaire_version_unique').on(
            table.questionnaireId,
            table.version,
        ),
    ],
);
export const surveyCollections = sqliteTable(
    'survey_collections',
    {
        kind: text('kind')
            .$type<'preparation' | 'reflection'>()
            .notNull()
            .default('preparation'),
        launchKey: text('launch_key').unique(),
        assignmentId: integer('assignment_id').references(
            () => confirmedAssignments.id,
            { onDelete: 'restrict' },
        ),
        assignmentSnapshot: text('assignment_snapshot', {
            mode: 'json',
        }).$type<ReflectionAssignment>(),
        id: integer('id').primaryKey({ autoIncrement: true }),
        name: text('name').notNull(),
        versionId: integer('version_id')
            .notNull()
            .references(() => questionnaireVersions.id, {
                onDelete: 'restrict',
            }),
        classId: integer('class_id').references(() => classes.id, {
            onDelete: 'set null',
        }),
        className: text('class_name').notNull(),
        collectionYear: integer('collection_year').notNull(),
        groupIds: text('group_ids', { mode: 'json' })
            .$type<number[]>()
            .notNull(),
        division: text('division'),
        projectId: integer('project_id').references(() => projects.id, {
            onDelete: 'set null',
        }),
        projectName: text('project_name'),
        originProjectId: integer('origin_project_id'),
        academicPeriod: text('academic_period').notNull(),
        createdBy: integer('created_by').references(() => users.id, {
            onDelete: 'set null',
        }),
        launchedAt: text('launched_at').notNull(),
        closedAt: text('closed_at'),
    },
    (table) => [
        index('survey_collections_project_id').on(table.projectId),
        index('survey_collections_class_id').on(table.classId),
    ],
);
export const surveyParticipants = sqliteTable(
    'survey_participants',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        surveyId: integer('survey_id')
            .notNull()
            .references(() => surveyCollections.id, { onDelete: 'restrict' }),
        studentId: integer('student_id')
            .notNull()
            .references(() => studentRecords.id, { onDelete: 'restrict' }),
        studentName: text('student_name').notNull(),
        snapshot: text('snapshot', { mode: 'json' })
            .$type<SurveyAudienceSnapshot>()
            .notNull(),
        addedAt: text('added_at').notNull(),
        addedBy: integer('added_by').references(() => users.id, {
            onDelete: 'set null',
        }),
    },
    (table) => [
        unique('survey_student_unique').on(table.surveyId, table.studentId),
        index('survey_participants_student_id').on(table.studentId),
    ],
);
export const surveyResponses = sqliteTable(
    'survey_responses',
    {
        entryProvenance: text('entry_provenance', {
            mode: 'json',
        }).$type<EntryProvenance>(),
        id: integer('id').primaryKey({ autoIncrement: true }),
        surveyId: integer('survey_id')
            .notNull()
            .references(() => surveyCollections.id, { onDelete: 'restrict' }),
        studentId: integer('student_id')
            .notNull()
            .references(() => studentRecords.id, { onDelete: 'restrict' }),
        versionId: integer('version_id')
            .notNull()
            .references(() => questionnaireVersions.id, {
                onDelete: 'restrict',
            }),
        requestId: integer('request_id').references(() => updateRequests.id, {
            onDelete: 'set null',
        }),
        answers: text('answers', { mode: 'json' })
            .$type<QuestionAnswers>()
            .notNull(),
        submittedAt: text('submitted_at').notNull(),
    },
    (table) => [
        unique('survey_response_student_unique').on(
            table.surveyId,
            table.studentId,
        ),
        index('survey_responses_student_id').on(table.studentId),
    ],
);
export const collaborationReports = sqliteTable(
    'collaboration_reports',
    {
        entryProvenance: text('entry_provenance', {
            mode: 'json',
        }).$type<EntryProvenance>(),
        id: integer('id').primaryKey({ autoIncrement: true }),
        respondentId: integer('respondent_id')
            .notNull()
            .references(() => studentRecords.id, { onDelete: 'restrict' }),
        peerId: integer('peer_id')
            .notNull()
            .references(() => studentRecords.id, { onDelete: 'restrict' }),
        answer: text('answer').$type<'worked' | 'never'>().notNull(),
        responseId: integer('response_id')
            .notNull()
            .references(() => surveyResponses.id, { onDelete: 'restrict' }),
        surveyId: integer('survey_id')
            .notNull()
            .references(() => surveyCollections.id, { onDelete: 'restrict' }),
        surveyName: text('survey_name').notNull(),
        projectId: integer('project_id').references(() => projects.id, {
            onDelete: 'set null',
        }),
        academicPeriod: text('academic_period').notNull(),
        questionnaireVersion: text('questionnaire_version').notNull(),
        submittedAt: text('submitted_at').notNull(),
    },
    (table) => [
        index('collaboration_respondent_date').on(
            table.respondentId,
            table.submittedAt,
        ),
        index('collaboration_peer_date').on(table.peerId, table.submittedAt),
        index('collaboration_reports_project_id').on(table.projectId),
        index('collaboration_reports_survey_id').on(table.surveyId),
    ],
);

// Only explicit positive, directed accounts in one activity. Negative/unknown answers stay in the reflection.
export const activityCollaborations = sqliteTable(
    'activity_collaborations',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        respondentId: integer('respondent_id')
            .notNull()
            .references(() => studentRecords.id, { onDelete: 'restrict' }),
        peerId: integer('peer_id')
            .notNull()
            .references(() => studentRecords.id, { onDelete: 'restrict' }),
        responseId: integer('response_id')
            .notNull()
            .references(() => surveyResponses.id, { onDelete: 'restrict' }),
        surveyId: integer('survey_id')
            .notNull()
            .references(() => surveyCollections.id, { onDelete: 'restrict' }),
        originProjectId: integer('origin_project_id').notNull(),
        submittedAt: text('submitted_at').notNull(),
    },
    (table) => [
        unique('activity_collaboration_response_peer').on(
            table.responseId,
            table.peerId,
        ),
        index('activity_collaboration_student').on(
            table.respondentId,
            table.submittedAt,
        ),
        index('activity_collaborations_survey_id').on(table.surveyId),
    ],
);

// Fixed-window counters for failed sign-ins and unknown access codes. Keys are
// hashes, so neither usernames nor network addresses are stored.
export const rateLimits = sqliteTable('rate_limits', {
    key: text('key').primaryKey(),
    windowStart: integer('window_start').notNull(),
    hits: integer('hits').notNull(),
});
