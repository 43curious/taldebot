import { eq } from 'drizzle-orm';
import { projects, students } from '../../db/schema';
import { db } from './db';
import { isArchivedProject } from './projectLifecycle';
import { positiveId } from './input';
import type {
    codeProjectSurveyAudience,
    codeSurveyStudent,
} from './surveyCollections';

export type SurveyData = {
    project: typeof projects.$inferSelect;
    allStudents: (typeof students.$inferSelect)[];
};

export type CodeProjectSurveyData = {
    project: SurveyData['project'];
    audience?: Awaited<ReturnType<typeof codeProjectSurveyAudience>>;
    context?: Awaited<ReturnType<typeof codeSurveyStudent>>;
    error?: unknown;
};

// Resolve collection reads before Astro streams the page and reports request timings.
async function loadCodeProjectSurvey(
    project: SurveyData['project'],
    student: string | null,
) {
    const data: CodeProjectSurveyData = { project };
    try {
        const { codeProjectSurveyAudience, codeSurveyStudent } =
            await import('./surveyCollections');
        data.audience = await codeProjectSurveyAudience(db, project);
        if (student !== null)
            data.context = await codeSurveyStudent(
                db,
                data.audience,
                positiveId.parse(student),
            );
    } catch (error) {
        data.error = error;
    }
    return data;
}

export async function loadProjectSurvey(
    accessCode: string | undefined,
    token: string | null,
    student: string | null,
) {
    if (!accessCode) return undefined;
    const project = await db.query.projects.findFirst({
        where: eq(projects.accessCode, accessCode),
    });
    if (!project || isArchivedProject(project)) return undefined;
    if (project.surveySettings?.activeSurveyId)
        return {
            kind: 'collection' as const,
            data: await loadCodeProjectSurvey(project, student),
        };
    const allStudents = await db.query.students.findMany({
        where: eq(students.projectId, project.id),
        orderBy: (row, { asc }) => [asc(row.name)],
    });
    const legacy = { kind: 'legacy' as const, data: { project, allStudents } };
    if (!token)
        return { ...legacy, token: null, context: undefined, invalid: false };
    try {
        const context = await (
            await import('./studentUpdates')
        ).requestContext(db, token, { includePreferences: false });
        if (
            context.request.scope !== 'project' ||
            context.request.projectId !== project.id
        )
            return {
                ...legacy,
                token: null,
                context: undefined,
                invalid: true,
            };
        return { ...legacy, token, context, invalid: false };
    } catch {
        return { ...legacy, token: null, context: undefined, invalid: true };
    }
}

export async function loadCollectionSurvey(token: string) {
    try {
        return await (
            await import('./surveyCollections')
        ).surveyRequestContext(db, token);
    } catch {
        return undefined;
    }
}
