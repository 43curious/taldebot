import type { APIRoute } from 'astro';
import { db } from '../../../lib/db';
import { saveProjectQuestions } from '../../../lib/projectQuestionnaires';
import { routeError } from '../../../lib/input';

export const POST: APIRoute = async ({ request, locals }) => {
    try {
        await saveProjectQuestions(
            db,
            locals.teacherAccess,
            await request.json(),
        );
        return Response.json({ success: true });
    } catch (error) {
        return routeError(error);
    }
};
