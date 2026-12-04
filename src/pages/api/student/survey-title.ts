import type { APIRoute } from 'astro';
import { db } from '../../../lib/db';
import { projectSurveyTitle } from '../../../lib/surveyCollections';

export const GET: APIRoute = async ({ url }) => {
    const title = await projectSurveyTitle(
        db,
        url.searchParams.get('code') ?? '',
    );
    return title === undefined
        ? new Response(null, { status: 404 })
        : Response.json({ title });
};
