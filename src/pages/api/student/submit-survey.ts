import type { APIRoute } from 'astro';
import { z } from 'zod';
import { db } from '../../../lib/db';
import { positiveId, routeError } from '../../../lib/input';
import { submitCollectionSurvey } from '../../../lib/surveyCollections';
const answers = { answers: z.unknown(), consent: z.boolean() };
const schema = z.union([
    z
        .object({
            token: z.string(),
            ...answers,
        })
        .strict(),
    z
        .object({
            accessCode: z.string().regex(/^\d{4}[A-Z]$/),
            surveyId: positiveId,
            studentId: positiveId,
            ...answers,
        })
        .strict(),
]);
export const POST: APIRoute = async ({ request }) => {
    try {
        const data = schema.parse(await request.json());
        await submitCollectionSurvey(
            db,
            'token' in data
                ? data.token
                : {
                      accessCode: data.accessCode,
                      surveyId: data.surveyId,
                      studentId: data.studentId,
                  },
            data.answers,
            data.consent,
        );
        return Response.json(
            { success: true },
            {
                headers: {
                    'Cache-Control': 'private, no-store',
                    'Referrer-Policy': 'no-referrer',
                },
            },
        );
    } catch (error) {
        const response = routeError(error);
        response.headers.set('Cache-Control', 'private, no-store');
        return response;
    }
};
