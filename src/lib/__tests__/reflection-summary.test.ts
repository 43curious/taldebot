import { expect, it } from 'vitest';
import type { ReflectionAssignment } from '../reflectionQuestionnaire';
import { reflectionQuestions } from '../reflectionQuestionnaire';
import {
    reflectionSummary,
    reflectionAssessmentRows,
    ratingStatistics,
    reportsNonParticipation,
} from '../reflectionSummary';
import { rubricSchema, rubricFromForm } from '../reflectionRubric';
import { validateSurveyAnswers } from '../surveyCollections';

const rubric = rubricSchema.parse([
    { criterion: 'responsibility', weight: 60 },
    { criterion: 'contribution', weight: 40 },
]);
const questions = reflectionQuestions(rubric);
const snapshot: ReflectionAssignment = {
    id: 10,
    originProjectId: 20,
    projectName: 'Dokumentala',
    revision: 1,
    confirmedAt: '2026-11-01T12:00:00Z',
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
        })),
    })),
};

it('validates selected criteria and weights before launching, retaining explicit non-ratings', () => {
    for (const invalid of [
        [],
        [{ criterion: 'responsibility', weight: 99 }],
        [
            { criterion: 'responsibility', weight: 50 },
            { criterion: 'responsibility', weight: 50 },
        ],
        [{ criterion: 'contribution', weight: 100.5 }],
    ]) {
        expect(rubricSchema.safeParse(invalid).success).toBe(false);
    }
    const form = new FormData();
    form.append('criterion', 'responsibility');
    form.set('weight_responsibility', '100');
    expect(rubricFromForm(form)).toEqual([
        { criterion: 'responsibility', weight: 100 },
    ]);
    const answers = validateSurveyAnswers(
        questions,
        {
            self_responsibility: 'did_not_participate',
            peer_responsibility: { 2: 'cannot_assess', 3: null },
        },
        1,
        [1, 2, 3],
    );
    expect(answers).toMatchObject({
        self_responsibility: 'did_not_participate',
        peer_responsibility: { 2: 'cannot_assess', 3: null },
    });
    for (const ratings of [
        { 1: 3 },
        { 4: 3 },
        { '02': 3 },
        { 2: 0 },
        { 2: 6 },
        { 2: 2.5 },
        { 2: '5' },
    ]) {
        expect(() =>
            validateSurveyAnswers(
                questions,
                { peer_responsibility: ratings },
                1,
                [1, 2, 3],
            ),
        ).toThrow();
    }
});

it('calculates weighted self and peer results within each captured team, excluding self and incomplete peer rubrics', () => {
    const responses: Parameters<typeof reflectionSummary>[2] = [
        {
            studentId: 1,
            answers: {
                team_overall: 5,
                self_responsibility: 5,
                self_contribution: 1,
                peer_responsibility: { 1: 5, 2: 3 },
                peer_contribution: { 1: 5, 2: 3 },
            },
        },
        {
            studentId: 2,
            answers: {
                team_overall: 3,
                self_responsibility: 'cannot_assess',
                peer_responsibility: { 1: 2 },
                peer_contribution: { 1: 4 },
            },
        },
        {
            studentId: 3,
            answers: {
                team_overall: 'did_not_participate',
                peer_responsibility: { 1: 1 },
            },
        },
        {
            studentId: 4,
            answers: {
                team_overall: 1,
                peer_responsibility: { 1: 5 },
                peer_contribution: { 1: 5 },
            },
        },
    ];
    const [team, solo] = reflectionSummary(snapshot, questions, responses);
    expect(team.overall).toMatchObject({ mean: 4, valid: 2, min: 3, max: 5 });
    expect(team.self).toEqual({ mean: 3.4, valid: 1 });
    expect(team.peer.mean).toBeCloseTo(2.9);
    expect(team.peer.valid).toBe(2);
    expect(team.members[0].self).toBeCloseTo(3.4);
    expect(team.members[0].peer).toBeCloseTo(2.8);
    expect(team.members[0].gap).toBeCloseTo(0.6);
    expect(team.members[0]).toMatchObject({ received: 1, expected: 2 });
    expect(team.members[0].criteria[0].peer).toMatchObject({
        mean: 1.5,
        valid: 2,
    });
    expect(team.members[1]).toMatchObject({ self: null, peer: 3, gap: null });
    expect(team.members[2]).toMatchObject({
        self: null,
        peer: null,
        received: 0,
    });
    expect(solo.members[0]).toMatchObject({
        peer: null,
        received: 0,
        expected: 0,
    });
    const rows = reflectionAssessmentRows(snapshot, questions, responses);
    expect(rows).toHaveLength(8);
    expect(rows[0]).toMatchObject({
        'Pisua (%)': 60,
        'Autoebaluazio haztatua (1–5)': 3.4,
        'Koebaluazio haztatua (1–5)': 2.8,
        'Jasotako errubrika osoak': 1,
    });
});

it('keeps missing data and legacy questionnaires readable without inventing assessments', () => {
    expect(reportsNonParticipation([], {})).toBe(false);
    expect(
        reportsNonParticipation(
            questions.filter((q) => q.type === 'self-rating'),
            { self_responsibility: 'did_not_participate' },
        ),
    ).toBe(false);
    expect(
        ratingStatistics([
            null,
            undefined,
            'cannot_assess',
            'did_not_participate',
            '5',
            0,
            6,
            2.5,
        ]),
    ).toEqual({ mean: null, valid: 0, min: null, max: null });
    const legacy = questions.filter(
        (q) => q.type !== 'self-rating' && q.type !== 'peer-rating',
    );
    const [team] = reflectionSummary(snapshot, legacy, [
        { studentId: 1, answers: { team_overall: 4 } },
    ]);
    expect(team.answered).toBe(1);
    expect(team.members[0]).toMatchObject({
        self: null,
        peer: null,
        criteria: [],
    });
    expect(reflectionAssessmentRows(snapshot, legacy, [])).toEqual([]);
});
