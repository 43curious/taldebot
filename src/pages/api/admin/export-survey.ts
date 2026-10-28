import type { APIRoute } from 'astro';
import { inArray, eq } from 'drizzle-orm';
import Papa from 'papaparse';
import { surveyExportRows } from '../../../lib/surveyExport';
import { db } from '../../../lib/db';
import { surveyResponses, questionnaireVersions } from '../../../../db/schema';
import { requireSurvey } from '../../../lib/surveyCollections';
import { positiveId, routeError, InputError } from '../../../lib/input';
export const GET: APIRoute = async ({ url, locals }) => {
    try {
        const context = await requireSurvey(
            db,
            locals.teacherAccess,
            positiveId.parse(url.searchParams.get('surveyId')),
        );
        const { survey } = context;
        const responses = await db.query.surveyResponses.findMany({
            where: eq(surveyResponses.surveyId, survey.id),
        });
        if (!responses.length)
            throw new InputError(
                'Ez dago jasotako erantzunik esportatzeko.',
                409,
            );
        const versions = await db.query.questionnaireVersions.findMany({
            where: inArray(
                questionnaireVersions.id,
                responses.map((row) => row.versionId),
            ),
        });
        const rows = surveyExportRows(context, responses, versions);
        const csv = Papa.unparse(rows, { escapeFormulae: true });
        return new Response('\uFEFF' + csv, {
            headers: {
                'Content-Type': 'text/csv; charset=utf-8',
                'Content-Disposition': `attachment; filename="inkesta-${survey.id}.csv"`,
                'Cache-Control': 'private, no-store',
            },
        });
    } catch (error) {
        return routeError(error);
    }
};
