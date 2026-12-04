import { localizedSkillGroups } from './skills';
import type { GraphStudent } from './studentReport';
import type { Relationship, RelationshipKind } from './tracking';
import type { PreferenceKind } from './trackingTypes';

export const graphSkills = localizedSkillGroups('eu').flatMap((group) =>
    group.skills.map((skill) => ({ ...skill, category: group.key })),
);
export const teamPalette = [
    '#d97706',
    '#7c3aed',
    '#0891b2',
    '#db2777',
    '#65a30d',
    '#78716c',
    '#4f46e5',
    '#b45309',
];

export const relationshipKinds = {
    comfort: { label: 'Konfort-zona', color: '#15803d' },
    preferWith: { label: 'Lan-hobespenak', color: '#7e22ce' },
    preferAvoid: { label: 'Saiheste-hobespenak', color: '#b91c1c' },
    restriction: { label: 'Derrigorrezko bereizketa', color: '#475569' },
} satisfies Record<RelationshipKind, { label: string; color: string }>;

export const connectionDirections = {
    outgoing: { label: 'Irteerakoa', dash: undefined },
    incoming: { label: 'Sarrerakoa', dash: '6 4' },
    reciprocal: { label: 'Elkarrekikoa', dash: '10 3 2 3' },
    restriction: { label: 'Irakaslearen araua', dash: '2 4' },
};

export type DirectionFilter = 'both' | 'outgoing' | 'incoming' | 'reciprocal';

export type GraphConnection = Relationship & {
    direction: keyof typeof connectionDirections;
    offset: number;
};

const directedKey = (source: number, target: number, kind: RelationshipKind) =>
    `${source}:${target}:${kind}`;

export function relationshipKey(edge: Relationship) {
    return `${directedKey(edge.source, edge.target, edge.kind)}:${edge.contextKey ?? ''}`;
}

// Use scoped canvas links as the source of truth. Profiles supply provenance for those links.
export function graphRelationships(
    students: GraphStudent[],
    links: Relationship[],
) {
    const active = students.filter(
        (student) =>
            !student.isExcluded && student.profile?.inSurveyAudience !== false,
    );
    const ids = new Set(active.map((student) => student.id));
    const details = new Map(
        active.flatMap((student) =>
            (student.profile?.relationships ?? [])
                .filter((edge) => !edge.incoming && edge.accessible)
                .map(
                    (edge) =>
                        [
                            directedKey(edge.source, edge.target, edge.kind),
                            edge,
                        ] as const,
                ),
        ),
    );
    const scoped = new Map<string, Relationship>();
    for (const edge of links) {
        if (
            edge.accessible === false ||
            edge.source === edge.target ||
            !ids.has(edge.source) ||
            !ids.has(edge.target)
        )
            continue;
        const detail = details.get(
            directedKey(edge.source, edge.target, edge.kind),
        );
        const link =
            !edge.contextKey || edge.contextKey === detail?.contextKey
                ? { ...detail, ...edge }
                : edge;
        const key =
            edge.kind === 'restriction'
                ? directedKey(
                      Math.min(edge.source, edge.target),
                      Math.max(edge.source, edge.target),
                      edge.kind,
                  )
                : relationshipKey(link);
        if (!scoped.has(key)) scoped.set(key, link);
    }
    return [...scoped.values()];
}

export function selectedConnections(
    relationships: Relationship[],
    selectedId: number | null,
    kind: RelationshipKind | 'all',
    direction: DirectionFilter,
): GraphConnection[] {
    if (selectedId === null) return [];
    const byPeer = new Map<number, Relationship[]>();
    for (const edge of relationships) {
        if (edge.source !== selectedId && edge.target !== selectedId) continue;
        const peer = edge.source === selectedId ? edge.target : edge.source;
        const links = byPeer.get(peer) ?? [];
        links.push(edge);
        byPeer.set(peer, links);
    }
    return [...byPeer.values()].flatMap((edges) => {
        const keys = new Set(
            edges
                .filter(
                    (edge) =>
                        edge.contextKey ||
                        (!edge.sourceLabel && !edge.submittedAt),
                )
                .map(relationshipKey),
        );
        return edges.flatMap((edge, index) => {
            if (kind !== 'all' && edge.kind !== kind) return [];
            const outgoing = edge.source === selectedId;
            const restriction = edge.kind === 'restriction';
            const reciprocal =
                !restriction &&
                keys.has(relationshipKey(edge)) &&
                keys.has(
                    relationshipKey({
                        ...edge,
                        source: edge.target,
                        target: edge.source,
                    }),
                );
            if (direction === 'reciprocal' && !reciprocal) return [];
            if (direction === 'incoming' && (outgoing || restriction))
                return [];
            if (direction === 'outgoing' && (!outgoing || restriction))
                return [];
            return [
                {
                    ...edge,
                    direction: restriction
                        ? 'restriction'
                        : reciprocal
                          ? 'reciprocal'
                          : outgoing
                            ? 'outgoing'
                            : 'incoming',
                    offset: (index - (edges.length - 1) / 2) * 24,
                },
            ];
        });
    });
}
export function graphSkillScore(student: GraphStudent, key: string) {
    const skill = graphSkills.find((skill) => skill.name === key);
    if (!skill) return null;
    const values: Partial<Record<string, number>> | undefined =
        student.assessment?.[skill.category];
    const value = values?.[skill.key];
    return typeof value === 'number' &&
        Number.isInteger(value) &&
        value >= 1 &&
        value <= 10
        ? value
        : null;
}
// Counts are directed choices within visible nodes; absence and restrictions are not student votes.
export function incomingPreferences(
    students: GraphStudent[],
    links: Relationship[],
    kind: PreferenceKind,
) {
    const visible = new Set(students.map((student) => student.id));
    const respondents = new Set(
        students
            .filter((student) =>
                student.profile?.preferenceKinds?.includes(kind),
            )
            .map((student) => student.id),
    );
    const incoming = new Map(
        students.map((student) => [student.id, new Set<number>()]),
    );
    for (const edge of links)
        if (
            edge.kind === kind &&
            visible.has(edge.source) &&
            visible.has(edge.target) &&
            respondents.has(edge.source)
        )
            incoming.get(edge.target)!.add(edge.source);
    return {
        respondents: respondents.size,
        total: students.length,
        counts: new Map(
            [...incoming].map(([id, sources]) => [id, sources.size]),
        ),
    };
}
export interface GraphAssignment {
    projectName: string;
    confirmedAt: string;
    revision: number;
    teams: { teamNumber: number; studentIds: number[] }[];
}
export type GraphTeamResult =
    | ({ id: string; kind: 'confirmed' } & GraphAssignment)
    | {
          id: string;
          kind: 'draft';
          projectName: string;
          algorithmVersion: 'v1' | 'v2';
          createdAt: string;
          teams: GraphAssignment['teams'];
      };
export function graphTeamResultLabel(result: GraphTeamResult): string {
    return result.kind === 'confirmed'
        ? `Berretsitako taldeak · ${result.revision}. berrikuspena`
        : `Gordetako emaitza · ${result.algorithmVersion}`;
}
