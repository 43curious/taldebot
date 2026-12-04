import { eq } from 'drizzle-orm';
import { projects, students } from '../../db/schema';
import { db } from './db';
import { isArchivedProject } from './projectLifecycle';

export type SurveyData = {
    project: typeof projects.$inferSelect;
    allStudents: (typeof students.$inferSelect)[];
};

export async function loadProjectSurvey(
    accessCode: string | undefined,
    token: string | null,
) {
    if (!accessCode) return undefined;
    const project = await db.query.projects.findFirst({
        where: eq(projects.accessCode, accessCode),
    });
    if (!project || isArchivedProject(project)) return undefined;
    if (project.surveySettings?.activeSurveyId)
        return { kind: 'collection' as const, project };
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
