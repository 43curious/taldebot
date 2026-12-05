import { expect, it } from 'vitest';
import {
    reflectionQuestions,
    type ReflectionAssignment,
} from '../reflectionQuestionnaire';
import {
    moduleEvaluationQuestions,
    moduleEvaluationSummary,
    moduleEvaluationRows,
} from '../moduleEvaluation';
import { standardQuestions } from '../questionnaires';
import { validateSurveyAnswers } from '../surveyCollections';
import { projectQuestionsSchema } from '../projectQuestionnaires';
import * as XLSX from 'xlsx';
import { evaluationWorkbook } from '../evaluationWorkbook';

const preparation = standardQuestions().filter(
    (q) => q.key === 'technical_camera' || q.key === 'soft_listening',
);
const questions = moduleEvaluationQuestions(preparation);
const snapshot: ReflectionAssignment = {
    id: 1,
    originProjectId: 1,
    projectName: 'Modulua',
    revision: 1,
    confirmedAt: '2026-10-01',
    confirmedBy: 1,
    teams: [[1, 2, 3], [4]].map((ids, index) => ({
        teamNumber: index + 1,
        members: ids.map((studentId) => ({
            studentId,
            studentName: `Ikaslea ${studentId}`,
            snapshot: {
                className: '2. maila',
                year: 2,
                division: null,
                groupIds: [],
                groupNames: [],
            },
            initialAssessment: {
                values: { technical_camera: 4, soft_listening: null },
                submittedAt: '2026-09-01',
            },
        })),
    })),
};

it('repeats the initial skills and validates 1–10 scores only for oneself and captured teammates', () => {
    expect(questions.filter((q) => q.type === 'skill')).toEqual(preparation);
    expect(
        moduleEvaluationQuestions(preparation, reflectionQuestions()),
    ).toEqual(questions);
    expect(
        projectQuestionsSchema.safeParse({
            projectId: 1,
            phase: 'reflection',
            questions,
        }).success,
    ).toBe(true);
    const answers = {
        technical_camera: 9,
        soft_listening: null,
        overall_self: 10,
        overall_peers: { 2: 1, 3: null },
        overall_self_note: 'Edizioa egin dut.',
        overall_peers_note: { 2: 'Gidoia idatzi du.' },
    };
    expect(validateSurveyAnswers(questions, answers, 1, [1, 2, 3])).toEqual(
        answers,
    );
    for (const value of [0, 11, 2.5, '8', 'cannot_assess']) {
        expect(() =>
            validateSurveyAnswers(
                questions,
                { ...answers, overall_self: value },
                1,
                [1, 2, 3],
            ),
        ).toThrow();
        expect(() =>
            validateSurveyAnswers(
                questions,
                { ...answers, overall_peers: { 2: value } },
                1,
                [1, 2, 3],
            ),
        ).toThrow();
    }
    for (const id of ['1', '4', '02'])
        expect(() =>
            validateSurveyAnswers(
                questions,
                { ...answers, overall_peers: { [id]: 8 } },
                1,
                [1, 2, 3],
            ),
        ).toThrow();
    expect(
        projectQuestionsSchema.safeParse({
            projectId: 1,
            phase: 'reflection',
            questions: questions.filter((q) => q.type !== 'peer-score'),
        }).success,
    ).toBe(false);
});

it('places raters in rows and recipients in columns, includes self scores, and caps the difference at ±2', () => {
    const [team, single] = moduleEvaluationSummary(snapshot, questions, [
        {
            studentId: 1,
            answers: {
                overall_self: 1,
                overall_peers: { 2: 9, 3: 10 },
                technical_camera: 7,
                soft_listening: 8,
            },
        },
        {
            studentId: 2,
            answers: { overall_self: 9, overall_peers: { 1: 1, 3: 10 } },
        },
        {
            studentId: 3,
            answers: { overall_self: 10, overall_peers: { 1: 1, 2: 9 } },
        },
        {
            studentId: 4,
            answers: { overall_self: 8, overall_peers: { 1: 10 } },
        },
    ]);
    expect(team.matrix.map((row) => row.scores)).toEqual([
        [1, 9, 10],
        [1, 9, 10],
        [1, 9, 10],
    ]);
    expect(team.groupMean).toBeCloseTo(20 / 3);
    expect(team.members.map((m) => m.adjustment)).toEqual([-2, 2, 2]);
    expect(team.members[0].difference).toBeCloseTo(1 - 20 / 3);
    expect(team.complete).toBe(true);
    expect(team.members[0].progress).toMatchObject([
        { initial: 4, final: 7, change: 3 },
        { initial: null, final: 8, change: null },
    ]);
    expect(single.members[0]).toMatchObject({
        mean: 8,
        peer: null,
        adjustment: 0,
    });
});

it('keeps missing scores unknown and equally weights student means while marking partial results provisional', () => {
    const responses: Parameters<typeof moduleEvaluationSummary>[2] = [
        { studentId: 1, answers: { overall_self: 5, overall_peers: { 2: 9 } } },
        { studentId: 2, answers: { overall_self: 7, overall_peers: {} } },
        { studentId: 4, answers: { overall_peers: { 1: 10 } } },
    ];
    const [team, single] = moduleEvaluationSummary(
        snapshot,
        questions,
        responses,
    );
    expect(team.members.map((m) => m.mean)).toEqual([5, 8, null]);
    expect(team.groupMean).toBe(6.5);
    expect(team.members.map((m) => m.adjustment)).toEqual([-1.5, 1.5, null]);
    expect(team.complete).toBe(false);
    expect(single.groupMean).toBeNull();
    expect(single.members[0].adjustment).toBeNull();
    const empty = moduleEvaluationSummary(snapshot, questions, []);
    expect(empty[0].groupMean).toBeNull();
    expect(
        moduleEvaluationRows(snapshot, questions, responses)[0][
            'Behin-behinekoa'
        ],
    ).toBe('Bai');
});

it('uses unrounded received means to produce the requested −0.7 adjustment', () => {
    const [team] = moduleEvaluationSummary(snapshot, questions, [
        {
            studentId: 1,
            answers: { overall_self: 7, overall_peers: { 2: 8, 3: 9 } },
        },
        {
            studentId: 2,
            answers: { overall_self: 8, overall_peers: { 1: 7, 3: 9 } },
        },
        {
            studentId: 3,
            answers: { overall_self: 8, overall_peers: { 1: 8, 2: 8 } },
        },
    ]);
    expect(team.groupMean).toBe(8);
    expect(team.members[0].adjustment).toBeCloseTo(-2 / 3);
    expect(team.members[0].adjustment?.toFixed(1)).toBe('-0.7');
});

it('keeps written comments private to the team, stores only written ones and lists them per recipient', () => {
    const answers = {
        technical_camera: null,
        soft_listening: null,
        overall_self: 8,
        overall_peers: { 2: 7 },
        overall_self_note: '  Muntaketa egin dut.  ',
        overall_peers_note: { 2: 'Soinua grabatu du.', 3: '   ' },
    };
    expect(
        validateSurveyAnswers(questions, answers, 1, [1, 2, 3]),
    ).toMatchObject({
        overall_self_note: 'Muntaketa egin dut.',
        overall_peers_note: { 2: 'Soinua grabatu du.' },
    });
    for (const notes of [
        { 4: 'Ez da taldekoa' },
        { 1: 'Neu' },
        { 2: 'x'.repeat(1001) },
    ])
        expect(() =>
            validateSurveyAnswers(
                questions,
                { ...answers, overall_peers_note: notes },
                1,
                [1, 2, 3],
            ),
        ).toThrow();
    // Self and teammate comments are configured together.
    expect(
        projectQuestionsSchema.safeParse({
            projectId: 1,
            phase: 'reflection',
            questions: questions.filter((q) => q.type !== 'peer-comment'),
        }).success,
    ).toBe(false);

    const [team] = moduleEvaluationSummary(snapshot, questions, [
        {
            studentId: 1,
            answers: validateSurveyAnswers(questions, answers, 1, [1, 2, 3]),
        },
        {
            studentId: 2,
            answers: {
                overall_self_note: 'Soinua eta grabazioa.',
                overall_peers_note: { 1: 'Muntaketa bikaina.' },
            },
        },
    ]);
    expect(team.members[1].comments).toEqual([
        {
            authorId: 2,
            authorName: 'Ikaslea 2',
            own: true,
            text: 'Soinua eta grabazioa.',
        },
        {
            authorId: 1,
            authorName: 'Ikaslea 1',
            own: false,
            text: 'Soinua grabatu du.',
        },
    ]);
    expect(team.members[2].comments).toEqual([]);
    const [row] = moduleEvaluationRows(snapshot, questions, [
        { studentId: 2, answers: { overall_peers_note: { 1: 'Ondo.' } } },
    ]);
    expect(row['Jasotako iruzkinak']).toBe('Ikaslea 2 (#2): Ondo.');
});

it('exports one sheet per team with the matrix, its indices and the comments', () => {
    const responses: Parameters<typeof moduleEvaluationSummary>[2] = [
        {
            studentId: 1,
            answers: {
                technical_camera: 7,
                overall_self: 8,
                overall_peers: { 2: 6, 3: null },
                overall_self_note: 'Edizioa egin dut.',
                overall_peers_note: { 2: 'Gidoia idatzi du.' },
            },
        },
        { studentId: 2, answers: { overall_self: 9, overall_peers: { 1: 7 } } },
    ];
    const workbook = XLSX.read(
        XLSX.write(
            evaluationWorkbook(
                moduleEvaluationSummary(snapshot, questions, responses),
            ),
            { type: 'buffer', bookType: 'xlsx' },
        ),
    );
    expect(workbook.SheetNames).toEqual(['1. taldea', '2. taldea']);
    const rows = XLSX.utils.sheet_to_json<unknown[]>(
        workbook.Sheets['1. taldea'],
        { header: 1, defval: null },
    );
    const row = (label: string) => rows.find((cells) => cells[0] === label);
    expect(rows[1]).toEqual([
        '2/3 erantzun',
        'Behin-behineko emaitzak',
        null,
        null,
    ]);
    // Rows are evaluators, columns recipients; unknown scores stay empty.
    expect(row('Ikaslea 1')).toEqual(['Ikaslea 1', 8, 6, null]);
    expect(row('Ikaslea 3 (erantzun gabe)')).toEqual([
        'Ikaslea 3 (erantzun gabe)',
        null,
        null,
        null,
    ]);
    expect(row('Ikaslearen koefizientea')).toEqual([
        'Ikaslearen koefizientea',
        7.5,
        7.5,
        null,
    ]);
    expect(row('Taldearen koefizientea')?.[1]).toBe(7.5);
    const camera = preparation.find((q) => q.key === 'technical_camera')!;
    expect(row(camera.label.eu)?.[1]).toBe('4 → 7');
    expect(rows.slice(-2)).toEqual([
        ['Ikaslea 1', 'Autoebaluazioa', 'Edizioa egin dut.', null],
        ['Ikaslea 2', 'Ikaslea 1', 'Gidoia idatzi du.', null],
    ]);
    const lone = XLSX.utils.sheet_to_json<unknown[]>(
        workbook.Sheets['2. taldea'],
        { header: 1 },
    );
    expect(lone.at(-1)).toEqual(['Iruzkinik ez']);
});
