import { showStudentRelationships } from './studentPrivacy';
import type { teamDrafts } from '../../db/schema';
import { indexPairHistory } from './pairHistory';
import { scoredSkills } from './skills';
import { algorithmSkills, improvesScore, teamScorer } from './teamScore';
import type { Allocation, FormationSnapshot } from './trackingTypes';

const confidentScore = 8;

function pairsByStudent(pairs: { student1Id: number; student2Id: number }[]) {
    const peers = new Map<number, Set<number>>();
    for (const { student1Id, student2Id } of pairs) {
        for (const [id, peer] of [
            [student1Id, student2Id],
            [student2Id, student1Id],
        ]) {
            const known = peers.get(id) ?? new Set<number>();
            known.add(peer);
            peers.set(id, known);
        }
    }
    return peers;
}

// Search from a valid allocation with the same objective as greedy placement.
// Only the two affected teams can change a swap's score.
export function improveSurveyAllocation(
    allocation: Allocation[],
    snapshot: FormationSnapshot,
): Allocation[] {
    if (allocation.length < 2) return allocation;
    const blocked = pairsByStudent(snapshot.restrictions);
    const { score: scoreTeam } = teamScorer(
        snapshot.inputs.map((input) => ({
            id: input.studentId,
            skills: algorithmSkills(input.assessment),
            ...input.preferences,
        })),
        snapshot.configuration.projectType,
        snapshot.history,
        snapshot.historyMode,
    );

    const teams = allocation.map((team) => ({
        ...team,
        score: scoreTeam(team.studentIds),
    }));
    // Scan the roster in order and bound the work even when many swaps improve it.
    let remainingWork = 500_000;
    search: for (let pass = 0; pass < 5; pass++) {
        let changed = false;
        for (const [index, first] of teams.entries()) {
            for (let next = index + 1; next < teams.length; next++) {
                const second = teams[next];
                for (let a = 0; a < first.studentIds.length; a++) {
                    for (let b = 0; b < second.studentIds.length; b++) {
                        remainingWork -=
                            first.studentIds.length + second.studentIds.length;
                        if (remainingWork < 0) break search;
                        const firstId = first.studentIds[a];
                        const secondId = second.studentIds[b];
                        if (
                            first.studentIds.some(
                                (id, i) =>
                                    i !== a && blocked.get(secondId)?.has(id),
                            ) ||
                            second.studentIds.some(
                                (id, i) =>
                                    i !== b && blocked.get(firstId)?.has(id),
                            )
                        )
                            continue;
                        const firstIds = first.studentIds.with(a, secondId);
                        const secondIds = second.studentIds.with(b, firstId);
                        const firstScore = scoreTeam(firstIds);
                        const secondScore = scoreTeam(secondIds);
                        if (
                            improvesScore(
                                [first.score, second.score],
                                [firstScore, secondScore],
                            )
                        ) {
                            first.studentIds = firstIds;
                            first.score = firstScore;
                            second.studentIds = secondIds;
                            second.score = secondScore;
                            changed = true;
                        }
                    }
                }
            }
        }
        if (!changed) break;
    }
    return teams.map(({ teamNumber, studentIds, justification }) => ({
        teamNumber,
        studentIds,
        justification,
    }));
}

export function surveyAllocationSummary(
    allocation: Allocation[],
    snapshot: FormationSnapshot,
) {
    const inputs = new Map(
        snapshot.inputs.map((input) => [input.studentId, input]),
    );
    const history = indexPairHistory(snapshot.history);
    const coverage = new Map<string, { label: string; teams: Set<number> }>();
    const explanations = new Map<number, string>();
    const memberExplanations = new Map<number, string>();

    for (const team of allocation) {
        const teamSkills = new Set<string>();
        const names = new Map(
            team.studentIds.flatMap((id) => {
                const input = inputs.get(id);
                return input ? [[id, input.name] as const] : [];
            }),
        );
        const members = [...names.keys()]
            .map((id) => {
                const input = inputs.get(id)!;
                const skills = scoredSkills(input.assessment).filter(
                    ({ val }) => (val ?? 0) >= confidentScore,
                );
                for (const skill of skills) {
                    teamSkills.add(skill.label);
                    if (skill.category === 'skillsSoft') continue;
                    const entry = coverage.get(skill.name) ?? {
                        label: skill.label,
                        teams: new Set<number>(),
                    };
                    entry.teams.add(team.teamNumber);
                    coverage.set(skill.name, entry);
                }

                const teammateNames = (ids: Iterable<number>) =>
                    Array.from(ids)
                        .filter((peer) => peer !== id && names.has(peer))
                        .map((peer) => names.get(peer))
                        .join(', ');
                // Students' choices shape the teams but are not shown.
                const chosen = (ids: Iterable<number>) =>
                    showStudentRelationships ? teammateNames(ids) : '';
                const anchors = chosen(input.preferences.comfort);
                const preferred = chosen(input.preferences.preferWith);
                const avoids = chosen(input.preferences.preferAvoid);
                const familiar = [...(history.get(id) ?? [])]
                    .filter(([peer]) => peer !== id && names.has(peer))
                    .map(
                        ([peer, projects]) => `${names.get(peer)} ×${projects}`,
                    )
                    .join(', ');
                const explanation = [
                    skills
                        .map(({ label, val }) => `${label} (${val}/10)`)
                        .join(', '),
                    anchors && `Konfiantzazko kideak taldean (${anchors})`,
                    preferred && `Hautatutako kideak taldean (${preferred})`,
                    avoids && `Bete gabeko saiheste-eskaerak (${avoids})`,
                    familiar && `Aurretik elkarrekin aritu dira (${familiar})`,
                ]
                    .filter(Boolean)
                    .join(' · ');
                if (!explanation) return;
                memberExplanations.set(input.participantId, explanation);
                return `${input.name} — ${explanation}`;
            })
            .filter(Boolean);
        const skills = [...teamSkills].sort((a, b) => a.localeCompare(b, 'eu'));
        explanations.set(
            team.teamNumber,
            [
                skills.length && `Gaitasun nabarmenak — ${skills.join(', ')}`,
                ...members,
            ]
                .filter(Boolean)
                .join('\n') ||
                'Ez dago nabarmentzeko gaitasunik gordetako datuetan.',
        );
    }
    return {
        explanations,
        memberExplanations,
        coverage: [...coverage.values()]
            .map(({ label, teams }) => ({ label, count: teams.size }))
            .sort((a, b) => a.label.localeCompare(b.label, 'eu')),
    };
}

export function generatedSurveySummary(
    draft:
        | Pick<
              typeof teamDrafts.$inferSelect,
              'source' | 'inputSnapshot' | 'allocation'
          >
        | undefined,
) {
    const snapshot = draft?.inputSnapshot;
    if (
        draft?.source === 'generated' &&
        snapshot &&
        (snapshot.method ?? 'survey') === 'survey'
    )
        return surveyAllocationSummary(draft.allocation, snapshot);
}
