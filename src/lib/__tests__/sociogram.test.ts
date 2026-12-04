import { expect, it } from 'vitest';
import {
    graphRelationships,
    graphSkillScore,
    incomingPreferences,
    selectedConnections,
} from '../sociogram';
import type { GraphStudent } from '../studentReport';
import type { Relationship } from '../tracking';
const student = (id: number, answered: boolean): GraphStudent => ({
    id,
    name: `Student ${id}`,
    email: null,
    hasCompleted: null,
    isExcluded: false,
    profile: {
        label: 'Survey',
        assessmentAt: null,
        assessmentSource: null,
        preferenceAt: null,
        needsReview: false,
        href: '/',
        motivationInContext: false,
        relationships: [],
        assignments: [],
        preferenceKinds: answered ? ['preferWith'] : [],
    },
});
it('uses only valid mapped self-assessments, preserving unasked and invalid values as unknown', () => {
    const s = student(1, true);
    s.assessment = {
        skillsNarrative: { writing: 7 },
        skillsTechnical: { camera: 11 },
        skillsManagement: {},
        skillsSoft: {},
    };
    expect(graphSkillScore(s, 'narrative_writing')).toBe(7);
    expect(graphSkillScore(s, 'technical_camera')).toBeNull();
    expect(graphSkillScore(s, 'soft_teamwork')).toBeNull();
    expect(graphSkillScore(s, 'unknown')).toBeNull();
});
it('counts unique directed choices within the visible class and reports actual question coverage', () => {
    const people = [student(1, true), student(2, true), student(3, false)];
    const summary = incomingPreferences(
        people,
        [
            { source: 1, target: 2, kind: 'preferWith' },
            { source: 1, target: 2, kind: 'preferWith' },
            { source: 3, target: 2, kind: 'preferWith' },
            { source: 99, target: 2, kind: 'preferWith' },
            { source: 2, target: 1, kind: 'restriction' },
            { source: 2, target: 99, kind: 'preferWith' },
        ],
        'preferWith',
    );
    expect(summary.respondents).toBe(2);
    expect(summary.total).toBe(3);
    expect(summary.counts.get(2)).toBe(1);
    expect(summary.counts.get(1)).toBe(0);
    expect(incomingPreferences(people, [], 'preferAvoid').respondents).toBe(0);
});

it('filters by exact type and distinguishes same-context reciprocity from other reverse choices', () => {
    const links: Relationship[] = [
        { source: 1, target: 2, kind: 'comfort', contextKey: 'survey:1' },
        { source: 2, target: 1, kind: 'comfort', contextKey: 'survey:2' },
        { source: 1, target: 2, kind: 'preferWith', contextKey: 'survey:1' },
        { source: 2, target: 1, kind: 'preferWith', contextKey: 'survey:1' },
        { source: 1, target: 3, kind: 'preferWith', contextKey: 'survey:1' },
        { source: 3, target: 1, kind: 'preferAvoid', contextKey: 'survey:1' },
        { source: 1, target: 2, kind: 'restriction' },
    ];
    expect(selectedConnections(links, null, 'all', 'both')).toEqual([]);
    const preferred = selectedConnections(links, 1, 'preferWith', 'both');
    expect(preferred.map((edge) => edge.direction)).toEqual([
        'reciprocal',
        'reciprocal',
        'outgoing',
    ]);
    expect(selectedConnections(links, 1, 'all', 'reciprocal')).toEqual(
        preferred.slice(0, 2),
    );
    expect(selectedConnections(links, 1, 'comfort', 'incoming')).toMatchObject([
        { source: 2, target: 1, direction: 'incoming' },
    ]);
    expect(selectedConnections(links, 1, 'comfort', 'outgoing')).toMatchObject([
        { source: 1, target: 2, direction: 'outgoing' },
    ]);
    expect(selectedConnections(links, 1, 'restriction', 'both')).toMatchObject([
        { kind: 'restriction', direction: 'restriction' },
    ]);
    const fromSamePair = selectedConnections(links, 1, 'all', 'both').filter(
        (edge) => edge.source === 2 || edge.target === 2,
    );
    expect(new Set(fromSamePair.map((edge) => edge.offset)).size).toBe(5);
});

it('adds provenance only to visible scoped connections and displays a teacher separation once', () => {
    const [a, b, c] = [student(1, true), student(2, false), student(3, false)];
    c.profile!.inSurveyAudience = false;
    a.profile!.relationships = [
        {
            source: 1,
            target: 2,
            kind: 'comfort',
            scope: 'project',
            peerName: b.name,
            accessible: true,
            incoming: false,
            sourceLabel: 'Older survey',
            submittedAt: '2025-11-02',
            contextKey: 'survey:1',
        },
    ];
    const edges = graphRelationships(
        [a, b, c],
        [
            { source: 1, target: 2, kind: 'comfort' },
            { source: 2, target: 3, kind: 'preferWith' },
            { source: 99, target: 2, kind: 'preferAvoid' },
            { source: 1, target: 2, kind: 'preferAvoid', accessible: false },
            { source: 1, target: 2, kind: 'restriction' },
            { source: 2, target: 1, kind: 'restriction' },
        ],
    );
    expect(edges).toMatchObject([
        {
            kind: 'comfort',
            sourceLabel: 'Older survey',
            submittedAt: '2025-11-02',
            contextKey: 'survey:1',
        },
        { kind: 'restriction' },
    ]);
});
