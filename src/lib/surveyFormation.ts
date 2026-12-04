import type { teamDrafts } from '../../db/schema';
import { historyScore, indexPairHistory } from './pairHistory';
import { scoredSkills, skillGroups } from './skills';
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

type TeamScore = {
    unmetAvoids: number;
    anchors: number;
    skills: number;
    partnerships: number;
};

function improves(
    first: TeamScore,
    second: TeamScore,
    previousFirst: TeamScore,
    previousSecond: TeamScore,
) {
    const change = (key: keyof TeamScore) =>
        first[key] + second[key] - previousFirst[key] - previousSecond[key];
    // The first changed criterion decides whether the swap improves the draft.
    return (
        (-change('unmetAvoids') ||
            change('anchors') ||
            change('skills') ||
            change('partnerships')) > 0
    );
}

// Search from a valid allocation. Only the two affected teams can change a swap's score.
export function improveSurveyAllocation(
    allocation: Allocation[],
    snapshot: FormationSnapshot,
): Allocation[] {
    if (allocation.length < 2) return allocation;
    const blocked = pairsByStudent(snapshot.restrictions);
    const previous = indexPairHistory(snapshot.history);
    const projectType = snapshot.configuration.projectType;
    const skillWeights = new Map(
        skillGroups.map(({ key, prefix }) => [
            key,
            projectType === prefix ? 4 : projectType === 'balanced' ? 2 : 1,
        ]),
    );
    const inputs = new Map(
        snapshot.inputs.map((input) => [
            input.studentId,
            {
                ...input.preferences,
                skills: scoredSkills(input.assessment)
                    .filter(
                        ({ category, val }) =>
                            category !== 'skillsSoft' &&
                            (val ?? 0) >= confidentScore,
                    )
                    .map(
                        ({ name, category }) =>
                            [name, skillWeights.get(category)!] as const,
                    ),
            },
        ]),
    );
    function scoreTeam(ids: number[]): TeamScore {
        const members = new Set(ids);
        const coveredSkills = new Map<string, number>();
        let unmetAvoids = 0;
        let anchors = 0;
        let partnerships = 0;
        for (const id of ids) {
            const input = inputs.get(id)!;
            unmetAvoids += input.preferAvoid.filter((peer) =>
                members.has(peer),
            ).length;
            anchors += Number(input.comfort.some((peer) => members.has(peer)));
            partnerships +=
                30 *
                input.preferWith.filter((peer) => members.has(peer)).length;
            const formerPeers = previous.get(id);
            if (formerPeers) {
                const candidates =
                    formerPeers.size < ids.length
                        ? formerPeers.keys()
                        : members;
                for (const peer of candidates)
                    if (peer > id && members.has(peer))
                        partnerships += historyScore(
                            snapshot.historyMode,
                            formerPeers.get(peer) ?? 0,
                        );
            }
            for (const [skill, weight] of input.skills)
                coveredSkills.set(skill, weight);
        }
        return {
            unmetAvoids,
            anchors,
            skills: [...coveredSkills.values()].reduce(
                (sum, weight) => sum + weight,
                0,
            ),
            partnerships,
        };
    }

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
                            improves(
                                firstScore,
                                secondScore,
                                first.score,
                                second.score,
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
                const anchors = teammateNames(input.preferences.comfort);
                const preferred = teammateNames(input.preferences.preferWith);
                const avoids = teammateNames(input.preferences.preferAvoid);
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
                'Ez dago nabarmentzeko gaitasun edo kide-hobespenik gordetako datuetan.',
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
