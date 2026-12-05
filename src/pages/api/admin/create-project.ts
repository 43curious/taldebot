import type { APIRoute } from 'astro';
import { db } from '../../../lib/db';
import { projectSchema, routeError } from '../../../lib/input';
import { createProject } from '../../../lib/projectOperations';
import {
    degreeHasCompetences,
    projectDefaultQuestions,
} from '../../../lib/degreeCompetences';
import { saveProjectQuestions } from '../../../lib/projectQuestionnaires';

export const POST: APIRoute = async ({ request, redirect, locals }) => {
    try {
        const data = projectSchema.parse(
            Object.fromEntries((await request.formData()).entries()),
        );
        const project = await createProject(db, data, locals.teacherAccess);
        // A degree with its own competences starts from its questionnaire, not the audiovisual one.
        if (await degreeHasCompetences(db, project))
            try {
                await saveProjectQuestions(db, locals.teacherAccess, {
                    projectId: project.id,
                    phase: 'preparation',
                    questions: await projectDefaultQuestions(db, project),
                });
            } catch {
                return redirect(
                    `/admin/monitor/${project.id}/questions?phase=preparation`,
                );
            }
        return redirect('/admin/dashboard');
    } catch (error) {
        return routeError(error);
    }
};
