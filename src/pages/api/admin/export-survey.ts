import type { APIRoute } from 'astro';
import { inArray, eq } from 'drizzle-orm';
import Papa from 'papaparse';
import { surveyExportRows } from '../../../lib/surveyExport';
import { reflectionAssessmentRows } from '../../../lib/reflectionSummary';
import { db } from '../../../lib/db';
import { surveyResponses, questionnaireVersions } from '../../../../db/schema';
import { requireSurvey } from '../../../lib/surveyCollections';
import { positiveId, routeError, InputError } from '../../../lib/input';
import { answersReviewable } from '../../../lib/studentPrivacy';
export const GET: APIRoute = async ({ url, locals }) => {
    try {
        const context = await requireSurvey(
            db,
            locals.teacherAccess,
            positiveId.parse(url.searchParams.get('surveyId')),
        );
        const { survey } = context;
        if (!answersReviewable(survey))
            throw new InputError(
                'Taldeak osatzeko inkestaren erantzunak ez dira esportatzen.',
                403,
            );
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
        const assessment = url.searchParams.get('view') === 'assessment';
        if (
            assessment &&
            (survey.kind !== 'reflection' || !survey.assignmentSnapshot)
        )
            throw new InputError(
                'Inkesta honek ez du talde-ebaluaziorik.',
                409,
            );
        const rows: Record<string, string | number>[] =
            assessment && survey.assignmentSnapshot
                ? reflectionAssessmentRows(
                      survey.assignmentSnapshot,
                      context.version.questions,
                      responses,
                  ).map((row) => ({
                      'Inkestaren IDa': survey.id,
                      Inkesta: survey.name,
                      'Hasiera-data': survey.launchedAt,
                      'Itxiera-data': survey.closedAt ?? '',
                      'Galdera-sortaren bertsioa': context.version.id,
                      ...row,
                  }))
                : surveyExportRows(context, responses, versions);
        if (!rows.length)
            throw new InputError(
                'Inkesta honek ez du auto- eta koebaluazioaren errubrikarik.',
                409,
            );
        const csv = Papa.unparse(rows, { escapeFormulae: true });
        return new Response('\uFEFF' + csv, {
            headers: {
                'Content-Type': 'text/csv; charset=utf-8',
                'Content-Disposition': `attachment; filename="${assessment ? 'ebaluazioa' : 'inkesta'}-${survey.id}.csv"`,
                'Cache-Control': 'private, no-store',
            },
        });
    } catch (error) {
        return routeError(error);
    }
};
