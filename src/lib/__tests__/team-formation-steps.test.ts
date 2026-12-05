import { describe, expect, it } from 'vitest';
import { applyRestrictions, validateAllocation } from '../allocationRules';
import { improveSurveyAllocation } from '../surveyFormation';
import { createTeams } from '../teamMatcher';
import { algorithmSkills, improvesScore, teamScorer } from '../teamScore';
import type {
    Allocation,
    AssessmentValues,
    FormationInput,
    FormationSnapshot,
} from '../trackingTypes';

type Person = {
    id: number;
    assessment?: AssessmentValues;
    comfort?: number[];
    preferWith?: number[];
    preferAvoid?: number[];
};

const blank: AssessmentValues = {
    skillsNarrative: {},
    skillsTechnical: {},
    skillsManagement: {},
    skillsSoft: {},
};
const rated = (
    skillsTechnical: AssessmentValues['skillsTechnical'],
    skillsSoft: AssessmentValues['skillsSoft'] = {},
): AssessmentValues => ({ ...blank, skillsTechnical, skillsSoft });

function input(person: Person): FormationInput {
    return {
        studentId: person.id,
        participantId: person.id,
        name: `Student ${person.id}`,
        assessmentId: null,
        assessmentDate: null,
        assessmentSource: null,
        preferenceDate: null,
        preferenceSubmissionId: null,
        assessment: person.assessment ?? blank,
        preferences: {
            comfort: person.comfort ?? [],
            preferWith: person.preferWith ?? [],
            preferAvoid: person.preferAvoid ?? [],
        },
        excluded: false,
        needsReview: false,
    };
}

function snapshot(
    people: Person[],
    restrictions: [number, number][] = [],
): FormationSnapshot {
    return {
        capturedAt: '2026-12-05',
        configuration: {
            projectType: 'balanced',
            numTeams: null,
            targetTeamSize: null,
            fallbackSkillValue: 5,
            policyVersion: 'test',
        },
        projectName: 'Test',
        academicPeriod: '2026-2027',
        historyMode: 'variety',
        inputs: people.map(input),
        history: [],
        restrictions: restrictions.map(([student1Id, student2Id], id) => ({
            id,
            student1Id,
            student2Id,
            reviewAt: '2027-06-30',
        })),
    };
}

const teams = (...members: number[][]): Allocation[] =>
    members.map((studentIds, index) => ({
        teamNumber: index + 1,
        studentIds,
        justification: '',
    }));
const together = (allocation: Allocation[], a: number, b: number) =>
    allocation.some(
        (team) => team.studentIds.includes(a) && team.studentIds.includes(b),
    );
const sizes = (allocation: Allocation[]) =>
    allocation.map((team) => team.studentIds.length);

function scorerFor(people: Person[]) {
    return teamScorer(
        people.map((person) => ({
            id: person.id,
            skills: algorithmSkills(person.assessment ?? blank),
            comfort: person.comfort ?? [],
            preferWith: person.preferWith ?? [],
            preferAvoid: person.preferAvoid ?? [],
        })),
        'balanced',
        [],
        'variety',
    );
}

describe('team objective', () => {
    it('counts a degree’s own competences like the standard skills', () => {
        // Magisterio-style competence stored under the technical area.
        const own = (value: number): AssessmentValues => ({
            ...blank,
            skillsTechnical: { 'ikasgela-kudeatzea': value } as never,
        });
        const { score } = scorerFor([
            { id: 1, assessment: own(9) },
            { id: 2, assessment: own(9) },
            { id: 3, assessment: own(2) },
            { id: 4, assessment: own(2) },
        ]);
        const spread = score([1, 3]).value + score([2, 4]).value;
        const stacked = score([1, 2]).value + score([3, 4]).value;
        expect(spread).toBeGreaterThan(stacked);
    });

    it('rewards spreading strong students and counts middle ratings', () => {
        const { score } = scorerFor([
            { id: 1, assessment: rated({ camera: 9 }) },
            { id: 2, assessment: rated({ camera: 9 }) },
            { id: 3, assessment: rated({ camera: 7 }) },
            { id: 4, assessment: rated({ camera: 6 }) },
        ]);
        expect(
            improvesScore(
                [score([1, 2]), score([3, 4])],
                [score([1, 3]), score([2, 4])],
            ),
        ).toBe(true);
        // A 7 improves a team's best camera rating over a 6.
        expect(score([3]).value).toBeGreaterThan(score([4]).value);
    });

    it('ranks unmet avoidance requests before every other signal', () => {
        const { score } = scorerFor([
            { id: 1, preferAvoid: [2], comfort: [2], preferWith: [2] },
            { id: 2 },
        ]);
        expect(improvesScore([score([1]), score([2])], [score([1, 2])])).toBe(
            false,
        );
    });

    it('balances soft-skill roles in both formation steps', () => {
        const motivator = rated({}, { motivation: 9 });
        const people: Person[] = [
            { id: 1, assessment: motivator },
            { id: 2, assessment: motivator },
            { id: 3 },
            { id: 4 },
        ];
        const greedy = createTeams(
            people.map((person) => ({
                id: person.id,
                name: `Student ${person.id}`,
                skills: algorithmSkills(person.assessment ?? blank),
                preferWith: [],
                preferAvoid: [],
                comfort: [],
                isExcluded: false,
            })),
            2,
            'balanced',
            [],
        );
        expect(
            together(
                greedy.map((team) => ({
                    teamNumber: team.teamNumber,
                    studentIds: team.memberIds,
                    justification: '',
                })),
                1,
                2,
            ),
        ).toBe(false);
        // The swap search splits motivators it is given together.
        const improved = improveSurveyAllocation(
            teams([1, 2], [3, 4]),
            snapshot(people),
        );
        expect(together(improved, 1, 2)).toBe(false);
    });
});

describe('restriction repair', () => {
    it('separates restricted students, keeping team sizes and placements', () => {
        const repaired = applyRestrictions(
            teams([1, 2, 3], [4, 5, 6]),
            snapshot([], [[1, 2]]).restrictions,
        );
        expect(together(repaired, 1, 2)).toBe(false);
        expect(sizes(repaired)).toEqual([3, 3]);
        expect(() =>
            validateAllocation(
                repaired,
                [1, 2, 3, 4, 5, 6],
                snapshot([], [[1, 2]]).restrictions,
            ),
        ).not.toThrow();
    });

    it('refuses rather than relaxing a restriction that cannot hold', () => {
        // Three mutually separated students cannot fit into two teams.
        expect(() =>
            applyRestrictions(
                teams([1, 2], [3, 4]),
                snapshot(
                    [],
                    [
                        [1, 2],
                        [1, 3],
                        [2, 3],
                    ],
                ).restrictions,
            ),
        ).toThrow(expect.objectContaining({ status: 409 }));
    });
});

describe('swap search', () => {
    it('meets an avoidance request without breaking restrictions or sizes', () => {
        const people = [1, 2, 3, 4, 5, 6].map((id) => ({
            id,
            preferAvoid: id === 1 ? [2] : [],
        }));
        // Swapping 2 with 4 would be simplest, but 4 must stay apart from 1.
        const restrictions: [number, number][] = [[1, 4]];
        const improved = improveSurveyAllocation(
            teams([1, 2, 3], [4, 5, 6]),
            snapshot(people, restrictions),
        );
        expect(together(improved, 1, 2)).toBe(false);
        expect(together(improved, 1, 4)).toBe(false);
        expect(sizes(improved)).toEqual([3, 3]);
    });

    it('never makes a greedy allocation worse', () => {
        // A deterministic mixed roster: ratings, anchors and requests.
        const people: Person[] = Array.from({ length: 18 }, (_, i) => {
            const id = i + 1;
            const at = (offset: number) => ((id * 7 + offset) % 10) + 1;
            return {
                id,
                assessment: rated(
                    { camera: at(1), sound: at(3), editing: at(5) },
                    { motivation: at(2), conflict: at(4), leadership: at(6) },
                ),
                comfort: id % 4 === 0 ? [((id + 5) % 18) + 1] : [],
                preferWith: id % 3 === 0 ? [((id + 2) % 18) + 1] : [],
                preferAvoid: id % 5 === 0 ? [((id + 8) % 18) + 1] : [],
            };
        });
        const state = snapshot(people);
        const { score } = scorerFor(people);
        const greedy = teams(
            ...createTeams(
                state.inputs.map((entry) => ({
                    id: entry.studentId,
                    name: entry.name,
                    skills: algorithmSkills(entry.assessment),
                    ...entry.preferences,
                    isExcluded: false,
                })),
                5,
                'balanced',
                [],
            ).map((team) => team.memberIds),
        );
        const improved = improveSurveyAllocation(greedy, state);
        const total = (allocation: Allocation[]) =>
            allocation.map((team) => score(team.studentIds));
        expect(improvesScore(total(improved), total(greedy))).toBe(false);
        expect(sizes(improved).sort()).toEqual(sizes(greedy).sort());
        expect(improved.flatMap((team) => team.studentIds).sort()).toEqual(
            greedy.flatMap((team) => team.studentIds).sort(),
        );
    });
});
