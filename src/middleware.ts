import { defineMiddleware } from 'astro/middleware';
import {
    signedInTeacher,
    requireMaster,
    requireProject,
    requireStudent,
} from './lib/access';
import { routeError } from './lib/input';
import { measuredRequest, timed } from './lib/requestMetrics';

export const onRequest = defineMiddleware(async (context, next) => {
    if (context.isPrerendered) return next();
    const privateRoute =
        context.url.pathname.startsWith('/admin/') ||
        context.url.pathname.startsWith('/api/admin/') ||
        context.url.pathname.startsWith('/api/student/') ||
        context.url.pathname.startsWith('/student/') ||
        context.url.pathname.startsWith('/en/student/');
    if (!privateRoute) return next();
    const handle = () =>
        measuredRequest(async () => {
            const path = context.url.pathname;
            if (
                (path.startsWith('/admin/') &&
                    ![
                        '/admin/login',
                        '/admin/login/submit',
                        '/admin/register',
                    ].includes(path)) ||
                path.startsWith('/api/admin/')
            ) {
                if (path !== '/api/admin/logout') {
                    const adminId = await timed('session', async () =>
                        context.session?.get<number>('adminId'),
                    );
                    // Resolve the session before middleware loads the database client.
                    const teacher = adminId
                        ? await timed('access', async () =>
                              signedInTeacher(
                                  (await import('./lib/db')).db,
                                  adminId,
                              ),
                          )
                        : undefined;
                    if (!teacher)
                        return path.startsWith('/api/')
                            ? new Response('Unauthorized', { status: 401 })
                            : context.redirect('/admin/login');
                    const { access, user } = teacher;
                    context.locals.teacherAccess = access;
                    context.locals.teacher = user;
                    try {
                        if (
                            [
                                '/admin/users',
                                '/admin/access',
                                '/admin/identity-review',
                            ].includes(path)
                        )
                            requireMaster(access);
                        const project = path.match(
                            /^\/admin\/(?:teams|monitor)\/(\d+)$/,
                        );
                        if (project) requireProject(access, Number(project[1]));
                        const student = path.match(
                            /^\/admin\/students\/(\d+)$/,
                        );
                        if (student) requireStudent(access, Number(student[1]));
                        if (
                            path.startsWith('/api/admin/') &&
                            context.url.searchParams.has('projectId')
                        ) {
                            const id = Number(
                                context.url.searchParams.get('projectId'),
                            );
                            if (Number.isSafeInteger(id) && id > 0)
                                requireProject(access, id);
                        }
                    } catch (error) {
                        return routeError(error);
                    }
                }
            }
            return timed('handler', next);
        });
    // Development only: a teacher's sandbox session, including the student
    // pages they open from it, reads and writes the sandbox database.
    const sandbox =
        import.meta.env.DEV &&
        (await context.session?.get<boolean>('sandbox')) === true;
    let response: Response;
    if (sandbox) {
        const { runInSandbox } = await import('./lib/sandbox');
        context.locals.sandbox = true;
        response = await runInSandbox(
            await context.session?.get<number>('adminId'),
            handle,
        );
    } else response = await handle();
    if (privateRoute)
        response.headers.set('Cache-Control', 'private, no-store');
    return response;
});
