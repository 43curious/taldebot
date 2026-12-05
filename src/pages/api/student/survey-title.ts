import type { APIRoute } from 'astro';
import { db } from '../../../lib/db';
import { guardedCodeLookup, requestAddress } from '../../../lib/rateLimit';
import { projectCodePreview } from '../../../lib/surveyCollections';

export const GET: APIRoute = async (context) => {
    const code = context.url.searchParams.get('code') ?? '';
    const result = await guardedCodeLookup(db, requestAddress(context), () =>
        projectCodePreview(db, code),
    );
    if (result.limited) return new Response(null, { status: 429 });
    return result.value === undefined
        ? new Response(null, { status: 404 })
        : Response.json(result.value);
};
