import { it, expect } from 'vitest';
import { createClient } from '@libsql/client';
import { hash } from 'bcryptjs';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { migrateDatabase } from '../../../scripts/migrations';
import { skillGroups } from '../skills';
import { standardQuestions } from '../questionnaires';

it('keeps class and dashboard actions available after a real login', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'taldebot-page-'));
    const db = createClient({ url: `file:${join(dir, 'test.db')}` });
    let server;
    try {
        await migrateDatabase(db);
        await db.execute({
            sql: "INSERT INTO users(username, hashed_password,role) VALUES (?, ?, 'master')",
            args: ['test', await hash('test-pass', 4)],
        });
        await db.execute(
            "INSERT INTO degrees(name) VALUES ('Media'), ('Engineering'), ('Arts')",
        );
        await db.execute(
            "INSERT INTO classes(name, year, degree_id) VALUES ('1. maila', 1, 1), ('Lab class', 2, 2), ('Unassigned class', 3, NULL)",
        );
        await db.execute(
            "INSERT INTO classes(name, year, degree_id) VALUES ('4. maila', 4, 1)",
        );
        await db.execute(
            "INSERT INTO class_members(class_id, name, email, tutor, division, academic_status) VALUES (1, 'Ane', 'ane@example.com', 'Maite', 'sormena', 'First-year track'), (1, 'Iker', NULL, NULL, 'digitala', NULL), (2, 'Leire', NULL, NULL, NULL, 'Second-year track')",
        );
        await db.execute(
            "INSERT INTO class_members(class_id, name, academic_status) VALUES (4, 'Miren', 'Legacy fourth-year track')",
        );
        await db.execute(
            "INSERT INTO projects (id, name, project_type, status, access_code) VALUES (1, 'Film lab', 'balanced', 'active', '1234A')",
        );
        await db.execute(
            "INSERT INTO students (project_id, name, has_completed) VALUES (1, 'Ane', 1), (1, 'Iker', 0)",
        );
        await db.execute(
            "INSERT INTO students (project_id, name, has_completed, is_excluded) VALUES (1, 'Absent Student', 1, 1)",
        );
        await db.execute(
            `INSERT INTO responses (student_id, project_id, skills_narrative, skills_technical, skills_management, skills_soft, prefer_with, prefer_avoid, comfort) VALUES (1, 1, '{"creativity":7,"writing":4}', '{}', '{}', '{}', '[]', '[]', '[2]')`,
        );
        await db.execute(
            "INSERT INTO projects (id, name, project_type, status) VALUES (2, 'New project', 'balanced', 'setup')",
        );
        await migrateDatabase(db);
        const port = await new Promise((resolve) => {
            const listener = createServer().listen(0, '127.0.0.1', () => {
                const port = listener.address().port;
                listener.close(() => resolve(port));
            });
        });
        const base = `http://127.0.0.1:${port}`;
        server = spawn(
            process.execPath,
            [
                'node_modules/astro/bin/astro.mjs',
                'dev',
                '--ignore-lock',
                '--port',
                String(port),
                '--host',
                '127.0.0.1',
            ],
            {
                env: {
                    ...process.env,
                    NODE_ENV: 'development',
                    VITEST: '',
                    VITEST_WORKER_ID: '',
                    LOCAL_DATABASE_URL: `file:${join(dir, 'test.db')}`,
                    TURSO_CONNECTION_URL: '',
                    TURSO_AUTH_TOKEN: '',
                },
                stdio: ['ignore', 'pipe', 'pipe'],
            },
        );
        let serverOutput = '';
        server.stdout.on('data', (chunk) => {
            serverOutput += chunk;
        });
        server.stderr.on('data', (chunk) => {
            serverOutput += chunk;
        });
        let ready = false;
        // A cold install needs time to initialize the SSR adapter.
        const startupDeadline = Date.now() + 30_000;
        while (Date.now() < startupDeadline && server.exitCode === null) {
            try {
                ready = (
                    await fetch(`${base}/admin/login`, {
                        signal: AbortSignal.timeout(500),
                    })
                ).ok;
            } catch {
                /* server starting */
            }
            if (ready) break;
            await new Promise((resolve) => setTimeout(resolve, 100));
        }
        expect(ready, serverOutput).toBe(true);
        expect(
            (
                await fetch(`${base}/admin/classes`, {
                    headers: { cookie: 'admin_session=active' },
                    redirect: 'manual',
                })
            ).status,
        ).toBe(302);
        expect(
            (
                await fetch(`${base}/admin/users`, {
                    headers: {
                        cookie: 'astro-session=ad96f327-3f16-4615-9ff0-65e6152c586f',
                    },
                    redirect: 'manual',
                })
            ).status,
        ).toBe(302);
        const rejectedLogin = await fetch(`${base}/admin/login/submit`, {
            method: 'POST',
            redirect: 'manual',
            headers: {
                origin: base,
                'content-type': 'application/x-www-form-urlencoded',
            },
            body: 'username=test&password=incorrect',
        });
        expect(rejectedLogin.status).toBe(401);
        expect(rejectedLogin.headers.get('cache-control')).toBe(
            'private, no-store',
        );
        expect(rejectedLogin.headers.get('set-cookie')).toBeNull();
        const rejectedHtml = await rejectedLogin.text();
        expect(rejectedHtml).toContain('Erabiltzaile edo pasahitz okerra');
        expect(rejectedHtml).toMatch(/name="username"[^>]*value="test"/);
        expect(rejectedHtml).not.toContain('value="incorrect"');
        const login = await fetch(`${base}/admin/login/submit`, {
            method: 'POST',
            redirect: 'manual',
            headers: {
                origin: base,
                'content-type': 'application/x-www-form-urlencoded',
            },
            body: 'username=test&password=test-pass',
        });
        expect(login.status).toBe(302);
        const cookie = login.headers.get('set-cookie')?.split(';')[0];
        expect(cookie).toMatch(/^astro-session=/);
        // The authenticated trial validates the same answers without changing any application table.
        const snapshot = async () => {
            const tables = (
                await db.execute(
                    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
                )
            ).rows;
            return Promise.all(
                tables.map(async ({ name }) => {
                    expect(name).toMatch(/^\w+$/);
                    return [
                        name,
                        (
                            await db.execute(
                                `SELECT * FROM "${name}" ORDER BY rowid`,
                            )
                        ).rows,
                    ];
                }),
            );
        };
        const beforeTrial = await snapshot();
        expect(
            (await fetch(`${base}/admin/survey-trial`, { redirect: 'manual' }))
                .status,
        ).toBe(302);
        expect(
            (
                await fetch(`${base}/api/admin/trial-survey`, {
                    method: 'POST',
                    headers: { origin: base },
                    body: new URLSearchParams(),
                })
            ).status,
        ).toBe(401);
        for (const lang of ['eu', 'en']) {
            const trial = await fetch(
                `${base}/admin/survey-trial?lang=${lang}`,
                { headers: { cookie } },
            );
            expect(trial.status).toBe(200);
            const html = await trial.text();
            expect(html).toContain('Ane Proba');
            expect(html).toContain('action="/api/admin/trial-survey"');
            expect(html).toContain(`data-lang="${lang}"`);
            expect(html).toContain(
                lang === 'eu' ? 'Inkestetara itzuli' : 'Back to surveys',
            );
            const answers = new URLSearchParams({
                projectId: '9000001',
                studentId: '9000001',
                lang,
                email: 'trial@example.com',
                terms: 'on',
                comfort: '[9000002]',
                preferWith: '[9000003]',
                preferAvoid: '[]',
                ...Object.fromEntries(
                    skillGroups.flatMap((group) =>
                        group.keys.map((key) => [
                            `${group.prefix}_${key}`,
                            '5',
                        ]),
                    ),
                ),
            });
            const submit = (body) =>
                fetch(`${base}/api/admin/trial-survey`, {
                    method: 'POST',
                    headers: { cookie, origin: base },
                    body,
                });
            const valid = await submit(answers);
            expect(valid.status).toBe(200);
            expect(await valid.json()).toEqual({ success: true });
            const foreign = new URLSearchParams(answers);
            foreign.set('comfort', '[1]');
            expect((await submit(foreign)).status).toBe(400);
            const realEndpoint = await fetch(
                `${base}/api/student/submit-form`,
                {
                    method: 'POST',
                    headers: { cookie, origin: base },
                    body: answers,
                    redirect: 'manual',
                },
            );
            expect(realEndpoint.ok).toBe(false);
        }
        expect(await snapshot()).toEqual(beforeTrial);
        const definitionResponse = await fetch(
            `${base}/api/admin/questionnaires`,
            {
                method: 'POST',
                headers: {
                    cookie,
                    origin: base,
                    'content-type': 'application/json',
                },
                body: JSON.stringify({
                    name: 'Trial version',
                    questions: standardQuestions().filter((q) =>
                        ['narrative_writing', 'collaboration'].includes(q.key),
                    ),
                }),
            },
        );
        expect(definitionResponse.status).toBe(200);
        const trialDefinition = await definitionResponse.json();
        const beforeCustomTrial = await snapshot();
        const customPreview = await fetch(
            `${base}/admin/questionnaires/preview?version=${trialDefinition.versionId}`,
            { headers: { cookie } },
        );
        expect(customPreview.status).toBe(200);
        expect(await customPreview.text()).toContain('Ane Proba');
        const customPayload = {
            versionId: trialDefinition.versionId,
            studentId: 9000001,
            consent: true,
            answers: {
                narrative_writing: 8,
                collaboration: { 9000002: 'never' },
            },
        };
        const customSubmit = async (body, authenticated = true) =>
            fetch(`${base}/api/admin/trial-questionnaire`, {
                method: 'POST',
                headers: {
                    ...(authenticated ? { cookie } : {}),
                    origin: base,
                    'content-type': 'application/json',
                },
                body: JSON.stringify(body),
            });
        expect((await customSubmit(customPayload, false)).status).toBe(401);
        expect(
            (await customSubmit({ ...customPayload, studentId: 1 })).status,
        ).toBe(400);
        expect((await customSubmit(customPayload)).status).toBe(200);
        expect(await snapshot()).toEqual(beforeCustomTrial);
        const malformedDeletion = await fetch(
            `${base}/api/admin/delete-project`,
            {
                method: 'POST',
                headers: {
                    cookie,
                    origin: base,
                    'content-type': 'application/json',
                },
                body: JSON.stringify({ projectId: true }),
            },
        );
        expect(malformedDeletion.status).toBe(400);
        expect(
            (await db.execute('SELECT COUNT(*) AS n FROM projects')).rows[0].n,
        ).toBe(2);
        const malformedReset = await fetch(
            `${base}/api/admin/reset-student?projectId=1&studentId=2x`,
            {
                method: 'POST',
                headers: { cookie, origin: base },
            },
        );
        expect(malformedReset.status).toBe(400);
        const entry = await (
            await fetch(`${base}/admin/classes`, { headers: { cookie } })
        ).text();
        expect(entry).toContain('id="scope-degree"');
        expect(entry).toContain('Leire');
        expect(entry).not.toContain('Miren');
        const browse = await (
            await fetch(`${base}/admin/classes?degree=1`, {
                headers: { cookie },
            })
        ).text();
        expect(browse).toContain('Media');
        expect(browse).toContain('Ane');
        expect(browse).toContain('Sormena');
        expect(browse).toMatch(/Ibilbidea:\s*First-year track/);
        expect(browse).toContain('id="scope-degree"');
        expect(browse).toContain('id="scope-class"');
        expect(browse).not.toContain('id="student-report"');
        expect(browse).not.toContain('Miren');
        expect(browse).not.toContain('Leire');
        const edit = await (
            await fetch(`${base}/admin/classes?mode=edit`, {
                headers: { cookie },
            })
        ).text();
        expect(edit).not.toContain('Klase gabe');
        expect(edit).toContain('Klasea gehitu');
        expect(edit).toContain('Gorde aldaketak');
        expect(edit).toContain('aria-describedby="csv-help"');
        expect(edit).toContain('href="/admin/groups?class=1"');
        expect(browse).toContain('role="search"');
        expect(browse).toContain('ane@example.com');
        expect(browse).toMatch(
            /\/admin\/classes\?mode=edit(?:&amp;|&#38;|&)degree=1(?:&amp;|&#38;|&)class=1"/,
        );

        const classPage = async (query) => {
            const params = new URLSearchParams(query);
            if (!params.has('degree') && !params.has('mode'))
                params.set('degree', '1');
            return (
                await fetch(`${base}/admin/classes?${params}`, {
                    headers: { cookie },
                })
            ).text();
        };
        for (const query of [
            'q=aNe',
            'q=ane%40example.com',
            'q=maite',
            'q=ane&degree=1&year=1',
        ]) {
            const results = await classPage(query);
            expect(results).toContain('1 klase · 1 ikasle');
            expect(results).toContain('Ane');
            expect(results).not.toContain('Iker');
            expect(results).not.toContain('Leire');
        }
        const degreeResults = await classPage('degree=2&year=2');
        expect(degreeResults).toContain('Lab class');
        expect(degreeResults).toContain('Leire');
        expect(degreeResults).toMatch(/Ibilbidea:\s*Second-year track/);
        expect(degreeResults).not.toContain('Ane');
        const unassigned = await classPage('degree=none');
        expect(unassigned).toContain('Unassigned class');
        expect(unassigned).not.toContain('Lab class');
        const fourthYear = await classPage('degree=1&class=4');
        expect(fourthYear).toContain('Miren');
        expect(fourthYear).not.toContain('Ibilbidea');
        expect(fourthYear).not.toContain('Legacy fourth-year track');
        expect(fourthYear).not.toContain('ane@example.com');
        // Both public locales render the shared survey and use the same validated route.
        for (const lang of ['eu', 'en']) {
            const prefix = lang === 'en' ? '/en' : '';
            const publicSurvey = await fetch(
                `${base}${prefix}/student/form/1234A`,
            );
            const publicHtml = await publicSurvey.text();
            expect(publicSurvey.status).toBe(200);
            expect(publicHtml).toContain('id="student-form"');
            const selector = publicHtml.match(
                /<select[^>]*id="studentSelect"[\s\S]*?<\/select>/,
            )[0];
            expect(selector.split('>')[0]).not.toContain('disabled');
            expect(selector).toContain('Iker');
            expect(selector).not.toContain('Absent Student');
            const badLink = await fetch(
                `${base}${prefix}/student/form/1234A?token=invalid`,
            );
            expect(await badLink.text()).not.toContain('id="student-form"');
            const identity = (
                await db.execute(
                    'SELECT student_record_id FROM students WHERE id=2',
                )
            ).rows[0].student_record_id;
            const linkResponse = await fetch(
                `${base}/api/admin/student-update-request`,
                {
                    method: 'POST',
                    headers: {
                        cookie,
                        origin: base,
                        'content-type': 'application/json',
                    },
                    body: JSON.stringify({
                        studentId: Number(identity),
                        participantId: 2,
                        projectId: 1,
                        assessmentAsked: true,
                        preferencesAsked: true,
                    }),
                },
            );
            expect(linkResponse.status).toBe(200);
            const link = await linkResponse.json();
            const survey = await fetch(
                `${base}${prefix}/student/form/1234A?token=${link.token}`,
            );
            expect(survey.status).toBe(200);
            const html = await survey.text();
            expect(html).toContain(`lang="${lang}"`);
            expect(html).toContain(`name="lang" value="${lang}"`);
            expect(html).toMatch(/value="2" selected/);
            expect(
                html.match(
                    /<select[^>]*id="studentSelect"[\s\S]*?<\/select>/,
                )[0],
            ).not.toContain('Absent Student');
            expect(html).toContain('Iker');
            expect(
                html.match(/<select[^>]*id="studentSelect"[^>]*>/)[0],
            ).toContain('disabled');
            const missing = await fetch(`${base}${prefix}/student/form/9999Z`, {
                redirect: 'manual',
            });
            expect(missing.headers.get('location')).toBe(
                `${prefix}/?error=not_found`,
            );
            const data = new URLSearchParams({
                requestToken: link.token,
                projectId: '1',
                studentId: '2',
                lang,
                email: 'iker@example.com',
                comfort: '[1]',
                preferWith: '[]',
                preferAvoid: '[]',
                ...Object.fromEntries(
                    skillGroups.flatMap((group) =>
                        group.keys.map((key) => [
                            `${group.prefix}_${key}`,
                            '5',
                        ]),
                    ),
                ),
            });
            const malformed = new URLSearchParams(data);
            malformed.set('comfort', '[999]');
            const invalid = await fetch(`${base}/api/student/submit-form`, {
                method: 'POST',
                headers: { origin: base },
                body: malformed,
                redirect: 'manual',
            });
            expect(invalid.status).toBe(400);
            expect(invalid.headers.get('content-type')).toContain(
                'application/json',
            );
            const submitted = await fetch(`${base}/api/student/submit-form`, {
                method: 'POST',
                headers: { origin: base },
                body: data,
                redirect: 'manual',
            });
            expect(submitted.status).toBe(302);
            expect(submitted.headers.get('location')).toBe(
                `${prefix}/student/confirmation`,
            );
            const duplicate = await fetch(`${base}/api/student/submit-form`, {
                method: 'POST',
                headers: { origin: base },
                body: data,
                redirect: 'manual',
            });
            expect(duplicate.status).toBe(410);
            const reset = await fetch(
                `${base}/api/admin/reset-student?projectId=1&studentId=2`,
                { method: 'POST', headers: { cookie, origin: base } },
            );
            expect(reset.status).toBe(200);
            const publicData = new URLSearchParams(data);
            publicData.delete('requestToken');
            publicData.set('accessCode', '1234A');
            for (const patch of [
                { accessCode: '' },
                { accessCode: '9999Z' },
                { projectId: '2' },
                { studentId: '3' },
                { requestToken: 'invalid' },
            ]) {
                const rejected = await fetch(
                    `${base}/api/student/submit-form`,
                    {
                        method: 'POST',
                        headers: { origin: base },
                        body: new URLSearchParams({
                            ...Object.fromEntries(publicData),
                            ...patch,
                        }),
                        redirect: 'manual',
                    },
                );
                expect(rejected.status).toBeGreaterThanOrEqual(400);
            }
            const publicSubmitted = await fetch(
                `${base}/api/student/submit-form`,
                {
                    method: 'POST',
                    headers: { origin: base },
                    body: publicData,
                    redirect: 'manual',
                },
            );
            expect(publicSubmitted.status).toBe(302);
            expect(publicSubmitted.headers.get('location')).toBe(
                `${prefix}/student/confirmation`,
            );
            const studentEntry = await db.execute(
                'SELECT entry_provenance FROM responses WHERE student_id=2',
            );
            expect(JSON.parse(studentEntry.rows[0].entry_provenance)).toEqual({
                kind: 'student',
            });
            const publicDuplicate = await fetch(
                `${base}/api/student/submit-form`,
                {
                    method: 'POST',
                    headers: { origin: base },
                    body: publicData,
                    redirect: 'manual',
                },
            );
            expect(publicDuplicate.status).toBe(400);
            expect(
                (
                    await fetch(
                        `${base}/api/admin/reset-student?projectId=1&studentId=2`,
                        { method: 'POST', headers: { cookie, origin: base } },
                    )
                ).status,
            ).toBe(200);
            // Old archived projects may have a status without an archived_at date.
            await db.execute(
                "UPDATE projects SET status='archived' WHERE id=1",
            );
            const archived = await fetch(
                `${base}${prefix}/student/form/1234A`,
                { redirect: 'manual' },
            );
            expect(archived.headers.get('location')).toBe(
                `${prefix}/?error=not_found`,
            );
            expect(
                (
                    await fetch(`${base}/api/student/submit-form`, {
                        method: 'POST',
                        headers: { origin: base },
                        body: publicData,
                        redirect: 'manual',
                    })
                ).status,
            ).toBe(400);
            await db.execute("UPDATE projects SET status='active' WHERE id=1");
        }

        const reports = await (
            await fetch(`${base}/admin/graph?degree=1&class=1`, {
                headers: { cookie },
            })
        ).text();
        expect(reports).toContain('id="report-roster"');
        expect(reports).toContain('Ane');
        expect(reports).toContain('Iker');
        expect(reports).not.toContain('Leire');
        const { student_record_id: aneId } = (
            await db.execute(
                "SELECT student_record_id FROM class_members WHERE class_id=1 AND name='Ane'",
            )
        ).rows[0];
        const reportUrl = new URL(
            `/admin/classes?degree=1&class=1&student=${aneId}#student-report`,
            base,
        );
        expect(reports).toContain(
            `href="?degree=1&amp;class=1&amp;student=${aneId}&amp;reveal=1#student-report"`,
        );
        const report = await (
            await fetch(reportUrl, { headers: { cookie } })
        ).text();
        expect(report).toContain('Ikaslearen txostena');
        expect(report).toContain('href="?degree=1&amp;class=1#report-roster"');
        expect(report).toContain(`href="/admin/students/${aneId}"`);
        expect(report).toContain('Autoebaluazioa');
        const filteredReport = await classPage(
            `class=1&student=${aneId}&q=iker`,
        );
        expect(filteredReport).toContain('id="student-report"');
        expect(filteredReport).toContain('1 klase · 1 ikasle');
        expect(report).toContain('Sormena');
        expect(report).toMatch(/<figcaption[^>]*>\s*Film lab/);
        expect(report).toMatch(/<select[^>]*name="project"/);
        expect(report).toMatch(/height:\s*70%/);
        expect(report).toMatch(/height:\s*40%/);
        expect(report.match(/<figure\b/g)).toHaveLength(1);
        expect(report).not.toContain('Konfort-zona');
        expect(report).not.toContain('Saihestuak');
        reportUrl.searchParams.set('q', 'ane');
        reportUrl.searchParams.set('view', 'history');
        reportUrl.searchParams.set('skill', 'writing');
        const writingReport = await (
            await fetch(reportUrl, { headers: { cookie } })
        ).text();
        expect(writingReport).toMatch(/<figcaption[^>]*>\s*Idazketa/);
        expect(writingReport).toMatch(/height:\s*40%/);
        expect(writingReport).toContain('name="q" value="ane"');
        reportUrl.searchParams.set('view', 'project');
        reportUrl.searchParams.set('project', '1');
        const projectReport = await (
            await fetch(reportUrl, { headers: { cookie } })
        ).text();
        expect(projectReport).toMatch(/<figcaption[^>]*>\s*Film lab/);
        expect(projectReport).toMatch(/<select[^>]*name="project"/);
        expect(projectReport).toMatch(/height:\s*70%/);
        expect(projectReport).toMatch(/height:\s*40%/);
        reportUrl.searchParams.delete('q');
        reportUrl.searchParams.set('degree', '2');
        reportUrl.searchParams.set('class', '2');
        const otherReports = await (
            await fetch(reportUrl, { headers: { cookie } })
        ).text();
        expect(otherReports).toContain('Leire');
        expect(otherReports).not.toContain('Film lab');
        expect(otherReports).not.toContain('id="student-report"');
        const empty = await classPage('q=not-found');
        expect(empty).toContain('Ez da emaitzarik aurkitu');
        expect(empty).toContain('0 klase · 0 ikasle');
        const filteredEdit = await classPage('mode=edit&q=ane');
        expect(filteredEdit).toContain('value="Ane"');
        expect(filteredEdit).not.toContain('value="Iker"');
        expect(filteredEdit).toContain('name="mode" value="edit"');
        const directEdit = await classPage('mode=edit&class=1');
        expect(directEdit).toMatch(/<details[^>]*id="degree-1"[^>]* open/);
        expect(directEdit).toMatch(/<details open[^>]*id="class-1"/);
        const importPage = await classPage('mode=edit&class=3&import=1');
        expect(importPage).toMatch(
            /<details[^>]*id="import-students"[^>]* open/,
        );
        expect(importPage).toMatch(/<option value="3" selected/);

        const saved = await (
            await fetch(`${base}/admin/classes?mode=edit`, {
                method: 'POST',
                headers: {
                    cookie,
                    origin: base,
                    'content-type': 'application/x-www-form-urlencoded',
                },
                body: new URLSearchParams({
                    action: 'save-student',
                    id: '1',
                    classId: '1',
                    name: 'Ane Updated',
                    email: 'ane@example.com',
                    tutor: 'Maite',
                    division: 'sormena',
                }),
            })
        ).text();
        expect(saved).toContain('Ikaslea eguneratu da.');
        expect(saved).toContain('value="Ane Updated"');
        expect(saved).toMatch(/<details[^>]*id="degree-1"[^>]* open/);
        expect(saved).toMatch(/<details open[^>]*id="class-1"/);
        expect(saved).toMatch(/<details[^>]*id="student-1"[^>]* open/);
        const postClass = async (data) =>
            (
                await fetch(`${base}/admin/classes?mode=edit`, {
                    method: 'POST',
                    headers: {
                        cookie,
                        origin: base,
                        'content-type': 'application/x-www-form-urlencoded',
                    },
                    body: new URLSearchParams(data),
                })
            ).text();
        expect(
            await postClass({
                action: 'add-student',
                classId: '1',
                name: 'New Student',
                email: 'new@example.com',
            }),
        ).toContain('Ikaslea gehitu da.');
        expect(
            await postClass({
                action: 'import',
                classId: '1',
                csv: 'izena,email\nNew Student,new@example.com\nAnother Student,another@example.com',
            }),
        ).toContain('1 ikasle inportatu dira. 1 errepikatu saltatu dira.');
        const exported = await fetch(
            `${base}/api/admin/export-roster?classId=1`,
            { headers: { cookie } },
        );
        expect(exported.headers.get('content-type')).toContain('text/csv');
        expect(await exported.text()).toContain(
            '"New Student","new@example.com"',
        );
        const monitor = await (
            await fetch(`${base}/admin/monitor/1`, { headers: { cookie } })
        ).text();
        expect(monitor).toContain('aria-valuenow="50"');
        expect(monitor).toContain('1 / 2');
        expect(monitor).toContain('data-action="restore"');
        expect(monitor).toContain('Inkestaren esteka kopiatu');
        const pendingMonitor = await (
            await fetch(`${base}/admin/monitor/1?status=pending`, {
                headers: { cookie },
            })
        ).text();
        expect(pendingMonitor).toContain('Iker');
        expect(pendingMonitor).not.toContain('Absent Student');
        expect(pendingMonitor).not.toContain('data-action="reset"');
        const legacyMapUrl = await (
            await fetch(`${base}/admin/monitor/1?view=map`, {
                headers: { cookie },
            })
        ).text();
        expect(legacyMapUrl).toContain('Ane');
        expect(legacyMapUrl).not.toContain('Klasearen harremanen mapa');
        const dashboard = await (
            await fetch(`${base}/admin/dashboard`, { headers: { cookie } })
        ).text();
        const menu = dashboard.match(
            /<nav[^>]*aria-label="Menu nagusia"[^>]*>([\s\S]*?)<\/nav>/,
        )?.[1] ?? '';
        expect(
            [...menu.matchAll(/href="([^"]+)"/g)].map((link) => link[1]),
        ).toEqual([
            '/admin/dashboard',
            '/admin/classes',
            '/admin/surveys',
            '/admin/profile',
        ]);
        const masterSettings = await (
            await fetch(`${base}/admin/profile`, { headers: { cookie } })
        ).text();
        expect(masterSettings).toContain('href="/admin/identity-review"');
        expect(masterSettings).toContain('href="/admin/users"');
        expect(dashboard).toContain('Film lab');
        expect(dashboard).toContain('aria-valuenow="50"');
        expect(dashboard).toContain('1 / 2 ikaslek erantzun dute');
        expect(dashboard).toContain('Ez dago ikaslerik oraindik');
        expect(dashboard).toContain('data-access-code="1234A"');
        expect(dashboard.match(/class="copy-code-btn /g)).toHaveLength(1);
        expect(dashboard).toContain(
            'aria-label="Kopiatu Film lab proiektuaren kodea: 1234A"',
        );
        expect(dashboard).toContain(
            'role="status" aria-live="polite" aria-atomic="true"',
        );
        expect(dashboard.indexOf('Film lab')).toBeLessThan(
            dashboard.indexOf('Kodea:'),
        );
        expect(dashboard.indexOf('1234A')).toBeLessThan(
            dashboard.indexOf('aria-valuenow="50"'),
        );
        expect(dashboard).toContain('/admin/create-project');
        expect(dashboard).toContain('/admin/monitor/1');
        expect(dashboard).toContain('/admin/teams/1');
        expect(dashboard).toContain('data-project-id="1"');
        const noConfirmed = await fetch(
            `${base}/api/admin/send-notifications?projectId=2`,
            { method: 'POST', headers: { cookie, origin: base } },
        );
        expect(noConfirmed.status).toBe(409);
        const oldAccess = await fetch(`${base}/admin/access`, {
            headers: { cookie },
            redirect: 'manual',
        });
        expect(oldAccess.status).toBe(303);
        expect(oldAccess.headers.get('location')).toBe('/admin/users');
        const createdTeacher = await fetch(`${base}/admin/users`, {
            method: 'POST',
            headers: { cookie, origin: base },
            body: new URLSearchParams({
                action: 'create',
                username: 'scoped',
                password: 'scoped-pass',
                fullName: 'Scoped Teacher',
                email: '',
                role: 'admin',
                classId: '1',
            }),
        });
        expect(createdTeacher.status).toBe(200);
        const accountsHtml = await createdTeacher.text();
        expect(accountsHtml).toContain('Scoped Teacher');
        expect(accountsHtml).not.toContain('scoped-pass');
        expect(
            (await db.execute("SELECT role FROM users WHERE username='scoped'"))
                .rows[0].role,
        ).toBe('admin');
        const invalidAccount = await fetch(`${base}/admin/users`, {
            method: 'POST',
            headers: { cookie, origin: base },
            body: new URLSearchParams({
                action: 'create',
                username: 'retain-this-name',
                password: 'never-render-this',
                fullName: 'Retained Name',
                email: 'invalid-email',
                role: 'admin',
                classId: '1',
            }),
        });
        const invalidHtml = await invalidAccount.text();
        expect(invalidHtml).toContain('value="retain-this-name"');
        expect(invalidHtml).toContain('value="invalid-email"');
        expect(invalidHtml).not.toContain('never-render-this');
        expect(
            (
                await db.execute(
                    "SELECT id FROM users WHERE username='retain-this-name'",
                )
            ).rows,
        ).toHaveLength(0);
        const scopedLogin = await fetch(`${base}/admin/login/submit`, {
            method: 'POST',
            redirect: 'manual',
            headers: {
                origin: base,
                'content-type': 'application/x-www-form-urlencoded',
            },
            body: 'username=scoped&password=scoped-pass',
        });
        const scopedCookie = scopedLogin.headers
            .get('set-cookie')
            ?.split(';')[0];
        const scopedHeaders = { cookie: scopedCookie };
        const teacherReports = await fetch(
            `${base}/admin/classes?degree=1&class=1&student=${aneId}`,
            {
                headers: scopedHeaders,
            },
        );
        expect(teacherReports.status).toBe(200);
        const teacherReportsHtml = await teacherReports.text();
        expect(teacherReportsHtml).toContain('Ane');
        expect(teacherReportsHtml).not.toContain('Leire');
        expect(teacherReportsHtml).toContain('Ikaslearen txostena');
        const teacherSettings = await fetch(`${base}/admin/profile`, {
            headers: scopedHeaders,
        });
        expect(teacherSettings.status).toBe(200);
        const settingsHtml = await teacherSettings.text();
        expect(settingsHtml).not.toContain('href="/admin/identity-review"');
        expect(settingsHtml).not.toContain('href="/admin/users"');
        expect(
            (
                await fetch(`${base}/admin/surveys?degree=1&class=1`, {
                    headers: scopedHeaders,
                })
            ).status,
        ).toBe(200);
        expect(
            (
                await fetch(
                    `${base}/admin/questionnaires/preview?version=${trialDefinition.versionId}`,
                    { headers: scopedHeaders },
                )
            ).status,
        ).toBe(403);
        expect(
            (
                await fetch(`${base}/admin/survey-trial`, {
                    headers: scopedHeaders,
                })
            ).status,
        ).toBe(200);
        expect(
            (
                await fetch(`${base}/api/admin/export-roster?classId=1`, {
                    headers: scopedHeaders,
                })
            ).status,
        ).toBe(200);
        expect(
            (
                await fetch(`${base}/api/admin/export-roster?classId=2`, {
                    headers: scopedHeaders,
                })
            ).status,
        ).toBe(403);
        expect(
            (
                await fetch(`${base}/api/admin/export-data?projectId=1`, {
                    headers: scopedHeaders,
                })
            ).status,
        ).toBe(403);
        expect(
            (
                await fetch(`${base}/api/admin/generate-teams?projectId=1`, {
                    method: 'POST',
                    headers: { ...scopedHeaders, origin: base },
                })
            ).status,
        ).toBe(403);
        const peerId = (
            await db.execute(
                'SELECT student_record_id FROM class_members WHERE class_id=2 LIMIT 1',
            )
        ).rows[0].student_record_id;
        expect(
            (
                await fetch(`${base}/admin/students/${peerId}`, {
                    headers: scopedHeaders,
                })
            ).status,
        ).toBe(403);
        expect(
            (await fetch(`${base}/admin/access`, { headers: scopedHeaders }))
                .status,
        ).toBe(403);
        expect(
            (await fetch(`${base}/admin/users`, { headers: scopedHeaders }))
                .status,
        ).toBe(403);
        expect(
            (
                await fetch(`${base}/admin/users`, {
                    method: 'POST',
                    headers: { ...scopedHeaders, origin: base },
                    body: new URLSearchParams({
                        action: 'delete',
                        userId: '1',
                    }),
                })
            ).status,
        ).toBe(403);
        const scopedReports = await (
            await fetch(`${base}/admin/classes?degree=2&class=2`, {
                headers: scopedHeaders,
            })
        ).text();
        expect(scopedReports).not.toContain('Leire');
        const unconfirmedDelete = await fetch(
            `${base}/api/admin/delete-project`,
            {
                method: 'POST',
                headers: {
                    cookie,
                    origin: base,
                    'content-type': 'application/json',
                },
                body: JSON.stringify({ projectId: 2 }),
            },
        );
        expect(unconfirmedDelete.status).toBe(400);
        expect(
            (await db.execute('SELECT id FROM projects WHERE id=2')).rows,
        ).toHaveLength(1);
        const forbiddenDelete = await fetch(
            `${base}/api/admin/delete-project`,
            {
                method: 'POST',
                headers: {
                    ...scopedHeaders,
                    origin: base,
                    'content-type': 'application/json',
                },
                body: JSON.stringify({ projectId: 2, confirmed: true }),
            },
        );
        expect(forbiddenDelete.status).toBe(403);
        const lifecycleProject = (
            await db.execute(
                "INSERT INTO projects(name,project_type,status,owner_id) VALUES ('Lifecycle test','balanced','completed',2) RETURNING id",
            )
        ).rows[0].id;
        const lifecycle = async (action) =>
            fetch(`${base}/api/admin/archive-project`, {
                method: 'POST',
                headers: {
                    ...scopedHeaders,
                    origin: base,
                    'content-type': 'application/json',
                },
                body: JSON.stringify({
                    projectId: Number(lifecycleProject),
                    action,
                }),
            });
        expect((await lifecycle('archive')).status).toBe(200);
        expect(
            (
                await db.execute({
                    sql: 'SELECT status,status_before_archive FROM projects WHERE id=?',
                    args: [lifecycleProject],
                })
            ).rows[0],
        ).toEqual({ status: 'archived', status_before_archive: 'completed' });
        const archivedDashboard = await (
            await fetch(`${base}/admin/dashboard?archived=1`, {
                headers: scopedHeaders,
            })
        ).text();
        expect(archivedDashboard).toContain('Lifecycle test');
        expect(archivedDashboard).toContain('data-action="restore"');
        expect(archivedDashboard).not.toContain('data-action="delete"');
        expect((await lifecycle('restore')).status).toBe(200);
        expect(
            (
                await db.execute({
                    sql: 'SELECT status FROM projects WHERE id=?',
                    args: [lifecycleProject],
                })
            ).rows[0].status,
        ).toBe('completed');
        const permanentlyDeleted = await fetch(
            `${base}/api/admin/delete-project`,
            {
                method: 'POST',
                headers: {
                    cookie,
                    origin: base,
                    'content-type': 'application/json',
                },
                body: JSON.stringify({
                    projectId: Number(lifecycleProject),
                    confirmed: true,
                }),
            },
        );
        expect(permanentlyDeleted.status).toBe(200);
        expect(
            (
                await db.execute({
                    sql: 'SELECT id FROM projects WHERE id=?',
                    args: [lifecycleProject],
                })
            ).rows,
        ).toHaveLength(0);
        expect(
            (
                await db.execute({
                    sql: 'SELECT name FROM deleted_project_sources WHERE id=?',
                    args: [lifecycleProject],
                })
            ).rows[0].name,
        ).toBe('Lifecycle test');

        const newActivity = await fetch(`${base}/api/admin/create-project`, {
            method: 'POST',
            headers: { cookie, origin: base },
            redirect: 'manual',
            body: new URLSearchParams({
                name: 'No survey teams',
                numTeams: '2',
                projectType: 'balanced',
                adminEmail: 'test@example.com',
                studentList:
                    'Unsurveyed One\nUnsurveyed Two\nUnsurveyed Three\nUnsurveyed Four',
            }),
        });
        expect(newActivity.status).toBe(302);
        const formationProject = Number(
            (
                await db.execute(
                    "SELECT id FROM projects WHERE name='No survey teams'",
                )
            ).rows[0].id,
        );
        const randomDraft = await fetch(
            `${base}/api/admin/generate-teams?projectId=${formationProject}`,
            {
                method: 'POST',
                headers: { cookie, origin: base },
                redirect: 'manual',
                body: new URLSearchParams({ method: 'random', numTeams: '2' }),
            },
        );
        expect(randomDraft.status).toBe(302);
        expect(randomDraft.headers.get('location')).toBe(
            `/admin/teams/${formationProject}?version=v2`,
        );
        const teamsPage = await fetch(
            `${base}/admin/teams/${formationProject}`,
            { headers: { cookie } },
        );
        expect(teamsPage.status).toBe(200);
        expect(await teamsPage.text()).toContain('Unsurveyed One');
        const latestDraft = Number(
            (
                await db.execute({
                    sql: 'SELECT draft_id FROM teams WHERE project_id=? LIMIT 1',
                    args: [formationProject],
                })
            ).rows[0].draft_id,
        );
        const jsonPost = (body) =>
            fetch(`${base}/api/admin/team-draft`, {
                method: 'POST',
                headers: {
                    cookie,
                    origin: base,
                    'content-type': 'application/json',
                },
                body: JSON.stringify({ ...body, projectId: formationProject }),
            });
        expect(
            (await jsonPost({ action: 'confirm', draftId: latestDraft }))
                .status,
        ).toBe(200);
        const formationIds = (
            await db.execute({
                sql: 'SELECT student_record_id FROM students WHERE project_id=? ORDER BY id',
                args: [formationProject],
            })
        ).rows.map((row) => Number(row.student_record_id));
        expect(
            (
                await jsonPost({
                    action: 'manual',
                    numTeams: 2,
                    allocation: [
                        { teamNumber: 1, studentIds: formationIds.slice(0, 2) },
                        { teamNumber: 2, studentIds: formationIds.slice(2) },
                    ],
                })
            ).status,
        ).toBe(200);
        expect(
            (
                await db.execute({
                    sql: 'SELECT COUNT(*) n FROM confirmed_assignments WHERE project_id=?',
                    args: [formationProject],
                })
            ).rows[0].n,
        ).toBe(1);

        for (let i = 0; i < formationIds.length; i++) {
            const location = await fetch(
                `${base}/admin/students/${formationIds[i]}`,
                {
                    method: 'POST',
                    headers: { cookie, origin: base },
                    body: new URLSearchParams({
                        action: 'location',
                        termTimeTown: i < 2 ? 'Bilbao' : 'Donostia',
                    }),
                },
            );
            expect(location.status).toBe(200);
        }
        const invalidLocation = await fetch(
            `${base}/admin/students/${formationIds[0]}`,
            {
                method: 'POST',
                headers: { cookie, origin: base },
                body: new URLSearchParams({
                    action: 'location',
                    termTimeTown: 'x'.repeat(121),
                }),
            },
        );
        expect(await invalidLocation.text()).toContain(
            'value="' + 'x'.repeat(121) + '"',
        );
        expect(
            (
                await fetch(`${base}/admin/students/${formationIds[0]}`, {
                    method: 'POST',
                    headers: { ...scopedHeaders, origin: base },
                    body: new URLSearchParams({
                        action: 'location',
                        termTimeTown: 'Eibar',
                    }),
                })
            ).status,
        ).toBe(403);
        const geographicDraft = await fetch(
            `${base}/api/admin/generate-teams?projectId=${formationProject}`,
            {
                method: 'POST',
                headers: { cookie, origin: base, accept: 'application/json' },
                redirect: 'manual',
                body: new URLSearchParams({
                    method: 'location',
                    numTeams: '2',
                }),
            },
        );
        expect(geographicDraft.status).toBe(200);
        expect(geographicDraft.headers.get('location')).toBeNull();
        expect(await geographicDraft.json()).toEqual({
            url: `/admin/teams/${formationProject}?version=v2`,
        });
        const townTeams = await fetch(
            `${base}/admin/teams/${formationProject}`,
            { headers: { cookie } },
        );
        const townHtml = await townTeams.text();
        expect(townTeams.status).toBe(200);
        expect(townHtml).toContain('Bilbao');
        expect(townHtml).toContain('Donostia');
        const townDraftId = Number(
            (
                await db.execute({
                    sql: 'SELECT draft_id FROM teams WHERE project_id=? LIMIT 1',
                    args: [formationProject],
                })
            ).rows[0].draft_id,
        );
        expect(
            (await jsonPost({ action: 'confirm', draftId: townDraftId }))
                .status,
        ).toBe(200);
        expect(
            (
                await db.execute({
                    sql: 'SELECT COUNT(*) n FROM confirmed_assignments WHERE project_id=?',
                    args: [formationProject],
                })
            ).rows[0].n,
        ).toBe(2);
        const revoked = await fetch(`${base}/admin/users`, {
            method: 'POST',
            headers: { cookie, origin: base },
            body: new URLSearchParams({
                action: 'update',
                userId: '2',
                username: 'scoped',
                fullName: 'Scoped Teacher',
                email: '',
                role: 'admin',
            }),
        });
        expect(revoked.status).toBe(200);
        expect(
            (
                await fetch(`${base}/api/admin/export-roster?classId=1`, {
                    headers: scopedHeaders,
                })
            ).status,
        ).toBe(403);

        const enrollmentSource = (
            await db.execute(
                'SELECT id,student_record_id FROM class_members WHERE class_id=1 AND student_record_id IS NOT NULL LIMIT 1',
            )
        ).rows[0];
        const enrolled = await fetch(`${base}/admin/classes?mode=edit`, {
            method: 'POST',
            headers: { cookie, origin: base },
            body: new URLSearchParams({
                action: 'enroll-student',
                id: String(enrollmentSource.id),
                classId: '1',
                destinationClassId: '4',
                academicPeriod: '2026-2027',
            }),
        });
        expect(enrolled.status).toBe(200);
        const simultaneous = (
            await db.execute({
                sql: 'SELECT id,class_id FROM class_members WHERE student_record_id=? ORDER BY class_id',
                args: [enrollmentSource.student_record_id],
            })
        ).rows;
        expect(simultaneous.some((row) => row.class_id === 1)).toBe(true);
        const addedMembership = simultaneous.find((row) => row.class_id === 4);
        expect(addedMembership).toBeDefined();
        const endedMembership = await fetch(`${base}/admin/classes?mode=edit`, {
            method: 'POST',
            headers: { cookie, origin: base },
            body: new URLSearchParams({
                action: 'delete-student',
                id: String(addedMembership.id),
                classId: '4',
            }),
        });
        expect(endedMembership.status).toBe(200);
        expect(
            (
                await db.execute({
                    sql: 'SELECT id FROM class_members WHERE id=?',
                    args: [enrollmentSource.id],
                })
            ).rows,
        ).toHaveLength(1);

        const groupStudentIds = (
            await db.execute(
                'SELECT DISTINCT c.student_record_id FROM class_members c JOIN student_records p ON p.id=c.student_record_id WHERE c.class_id=1 AND p.needs_review=0 ORDER BY c.id LIMIT 2',
            )
        ).rows.map((row) => Number(row.student_record_id));
        expect(groupStudentIds).toHaveLength(2);
        const groupBody = new URLSearchParams({
            action: 'create',
            classId: '1',
            moduleName: 'Writing',
            name: 'Script team',
        });
        groupStudentIds.forEach((id) =>
            groupBody.append('studentId', String(id)),
        );
        const groupCreated = await fetch(
            `${base}/admin/groups?degree=1&class=1`,
            {
                method: 'POST',
                headers: { cookie, origin: base },
                body: groupBody,
            },
        );
        expect(groupCreated.status).toBe(200);
        expect(await groupCreated.text()).toContain('Script team');
        const reusableId = Number(
            (
                await db.execute(
                    "SELECT id FROM class_groups WHERE name='Script team'",
                )
            ).rows[0].id,
        );
        const projectScope = `degree=1&class=1&group=${reusableId}`;
        const selectedGroup = await (
            await fetch(`${base}/admin/groups?${projectScope}`, {
                headers: { cookie },
            })
        ).text();
        const dashboardLink = selectedGroup
            .match(/href="(\/admin\/dashboard\?[^"]+)"/)?.[1]
            ?.replaceAll('&amp;', '&');
        expect(dashboardLink).toBe(`/admin/dashboard?${projectScope}`);
        const scopedDashboard = await (
            await fetch(`${base}${dashboardLink}`, { headers: { cookie } })
        ).text();
        const createLink = scopedDashboard
            .match(/href="(\/admin\/create-project\?[^"]+)"/)?.[1]
            ?.replaceAll('&amp;', '&');
        expect(createLink).toBe(`/admin/create-project?${projectScope}`);
        const selectedGroupPage = await fetch(
            `${base}${createLink}`,
            { headers: { cookie } },
        );
        expect(selectedGroupPage.status).toBe(200);
        expect(await selectedGroupPage.text()).toContain('Script team');
        const activityFromGroup = await fetch(
            `${base}/api/admin/create-project`,
            {
                method: 'POST',
                redirect: 'manual',
                headers: { cookie, origin: base },
                body: new URLSearchParams({
                    name: 'Group audience',
                    numTeams: '1',
                    projectType: 'balanced',
                    adminEmail: 'test@example.com',
                    classGroupId: String(reusableId),
                    studentsJson: JSON.stringify(
                        groupStudentIds.map((id) => ({
                            name: 'Roster',
                            studentRecordId: id,
                        })),
                    ),
                }),
            },
        );
        expect(activityFromGroup.status).toBe(302);
        const audienceBefore = (
            await db.execute(
                "SELECT audience_snapshot FROM projects WHERE name='Group audience'",
            )
        ).rows[0].audience_snapshot;
        expect(JSON.parse(String(audienceBefore)).groupName).toBe(
            'Script team',
        );
        const changedGroup = await fetch(
            `${base}/admin/groups?degree=1&class=1&group=${reusableId}`,
            {
                method: 'POST',
                headers: { cookie, origin: base },
                body: new URLSearchParams({
                    action: 'save',
                    classId: '1',
                    groupId: String(reusableId),
                    moduleName: 'Writing',
                    name: 'Revised team',
                    studentId: String(groupStudentIds[0]),
                }),
            },
        );
        expect(changedGroup.status).toBe(200);
        expect(
            (
                await db.execute(
                    "SELECT audience_snapshot FROM projects WHERE name='Group audience'",
                )
            ).rows[0].audience_snapshot,
        ).toBe(audienceBefore);
        const forgedGroup = await fetch(
            `${base}/admin/groups?degree=1&class=1&group=${reusableId}`,
            {
                method: 'POST',
                headers: { ...scopedHeaders, origin: base },
                body: new URLSearchParams({
                    action: 'save',
                    classId: '1',
                    groupId: String(reusableId),
                    moduleName: 'Writing',
                    name: 'Denied rename',
                }),
            },
        );
        expect(await forgedGroup.text()).toContain('baimenik');
        expect(
            (
                await db.execute({
                    sql: 'SELECT name FROM class_groups WHERE id=?',
                    args: [reusableId],
                })
            ).rows[0].name,
        ).toBe('Revised team');

        // The current questionnaire uses its own audience without reloading legacy participants.
        const { id: collectionProjectId } = (
            await db.execute(
                "INSERT INTO projects (name, project_type, status, access_code) VALUES ('Collection project', 'balanced', 'active', '4617Z') RETURNING id",
            )
        ).rows[0];
        const collection = await db.execute({
            sql: "INSERT INTO survey_collections (name, version_id, class_id, class_name, collection_year, group_ids, project_id, origin_project_id, academic_period, launched_at) VALUES ('Collection survey workflow', ?, 1, 'Media', 1, '[]', ?, ?, '2026-2027', '2026-12-01') RETURNING id",
            args: [trialDefinition.versionId, collectionProjectId, collectionProjectId],
        });
        const surveyId = collection.rows[0].id;
        await db.execute({
            sql: "INSERT INTO survey_participants (survey_id, student_id, student_name, snapshot, added_at) VALUES (?, ?, 'Ane Collection', '{}', '2026-12-01')",
            args: [surveyId, aneId],
        });
        await db.execute({
            sql: 'UPDATE projects SET survey_settings = ? WHERE id = ?',
            args: [JSON.stringify({ activeSurveyId: surveyId }), collectionProjectId],
        });
        for (const prefix of ['', '/en']) {
            const url = `${base}${prefix}/student/form/4617Z`;
            const picker = await fetch(url);
            expect(await picker.text()).toContain('Ane Collection');
            // Each count includes the code-lookup limit read, run in parallel.
            expect(picker.headers.get('server-timing')).toContain(
                'db_queries;desc="5"',
            );
            const questionnaire = await fetch(`${url}?student=${aneId}`);
            expect(questionnaire.headers.get('server-timing')).toContain(
                'db_queries;desc="7"',
            );
            const html = await questionnaire.text();
            expect(html).toContain('Ane Collection');
            expect(html).not.toContain('id="student-form"');
        }
        const submitCollection = () =>
            fetch(`${base}/api/student/submit-survey`, {
                method: 'POST',
                headers: { origin: base, 'content-type': 'application/json' },
                body: JSON.stringify({
                    accessCode: '4617Z',
                    surveyId,
                    studentId: aneId,
                    consent: true,
                    answers: { narrative_writing: 8, collaboration: {} },
                }),
            });
        await db.execute({
            sql: 'UPDATE student_records SET needs_review=1 WHERE id=?',
            args: [aneId],
        });
        expect((await submitCollection()).status).toBe(403);
        await db.execute({
            sql: 'UPDATE student_records SET needs_review=0 WHERE id=?',
            args: [aneId],
        });
        await db.execute({
            sql: "UPDATE survey_collections SET closed_at='2026-12-02' WHERE id=?",
            args: [surveyId],
        });
        expect((await submitCollection()).status).toBe(410);
        await db.execute({
            sql: 'UPDATE survey_collections SET closed_at=NULL WHERE id=?',
            args: [surveyId],
        });
        expect((await submitCollection()).status).toBe(200);
        expect((await submitCollection()).status).toBe(409);
    } finally {
        if (server && server.exitCode === null && server.signalCode === null) {
            server.kill();
            await once(server, 'exit');
        }
        db.close();
        await rm(dir, { recursive: true, force: true });
    }
}, 60_000);
