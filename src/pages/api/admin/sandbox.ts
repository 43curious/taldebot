import type { APIRoute } from 'astro';

// Development only: enters, leaves or resets the teacher's sandbox.
export const POST: APIRoute = async ({ request, session, redirect }) => {
    if (!import.meta.env.DEV) return new Response('Not found', { status: 404 });
    const action = (await request.formData()).get('action');
    if (action === 'enter') session?.set('sandbox', true);
    else if (action === 'leave') session?.delete('sandbox');
    else if (action === 'reset') {
        const { resetSandbox } = await import('../../../lib/sandbox');
        await resetSandbox();
    } else return new Response('Unknown action', { status: 400 });
    return redirect(
        action === 'leave' ? '/admin/dashboard' : '/admin/classes',
        303,
    );
};
