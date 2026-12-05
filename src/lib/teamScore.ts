import {
    historyScore,
    indexPairHistory,
    type PairHistory,
} from './pairHistory';
import { skillGroups, skillScale, type Skills } from './skills';
import type { AssessmentValues, HistoryMode } from './trackingTypes';

// One objective for survey-informed teams, shared by greedy placement and the
// swap search. Unmet avoidance requests are ranked first; every other signal
// adds to a single value, so no criterion silently overrides all the others.

/** Fills unanswered skills with the scale's default so every team compares. */
export function algorithmSkills(values: AssessmentValues): Skills {
    return Object.fromEntries(
        skillGroups.map(({ key, keys }) => {
            const answered: Partial<Record<string, number>> = values[key];
            return [
                key,
                {
                    // A degree's own competences arrive as extra keys.
                    ...answered,
                    ...Object.fromEntries(
                        keys.map((skill) => [
                            skill,
                            answered[skill] ?? skillScale.defaultValue,
                        ]),
                    ),
                },
            ];
        }),
    ) as Skills;
}

export interface ScoredStudent {
    id: number;
    skills: Skills;
    preferWith: number[];
    preferAvoid: number[];
    comfort: number[];
}

export interface TeamScore {
    unmetAvoids: number;
    value: number;
}

export const scoreWeights = {
    /** A student whose anchor person shares the team. */
    anchor: 150,
    /** Each satisfied “work with” request. */
    preferWith: 30,
    /** Per point the team's best member rates a skill above the midpoint. */
    skillAboveMidpoint: 10,
    motivator: 20,
    mediator: 15,
    /** Each leader beyond the second. */
    extraLeader: -30,
} as const;

const skillMidpoint = 5;
const strongSoftSkill = 6;
const strongLeader = 7;
const comfortableLeaders = 2;

export function teamScorer(
    students: ScoredStudent[],
    projectType: string,
    history: PairHistory[],
    historyMode: HistoryMode,
) {
    const byId = new Map(students.map((student) => [student.id, student]));
    const partners = indexPairHistory(history);
    // Project skills count double, balanced projects weigh all skills evenly.
    const skillWeights = skillGroups
        .filter(({ key }) => key !== 'skillsSoft')
        .map(({ key, prefix, keys }) => ({
            key,
            // Every skill any student answered, so each degree's competences count.
            keys: [
                ...new Set([
                    ...keys,
                    ...students.flatMap((student) =>
                        Object.keys(student.skills[key]),
                    ),
                ]),
            ],
            weight:
                projectType === prefix
                    ? 2
                    : projectType === 'balanced'
                      ? 1
                      : 0.5,
        }));

    function score(ids: readonly number[]): TeamScore {
        const members = ids.map((id) => byId.get(id)!);
        const inTeam = new Set(ids);
        let unmetAvoids = 0;
        let value = 0;
        let leaders = 0;
        let motivator = false;
        let mediator = false;
        for (const member of members) {
            unmetAvoids += member.preferAvoid.filter((peer) =>
                inTeam.has(peer),
            ).length;
            if (member.comfort.some((peer) => inTeam.has(peer)))
                value += scoreWeights.anchor;
            value +=
                scoreWeights.preferWith *
                member.preferWith.filter((peer) => inTeam.has(peer)).length;
            const former = partners.get(member.id);
            if (former)
                for (const [peer, projects] of former)
                    if (peer > member.id && inTeam.has(peer))
                        value += historyScore(historyMode, projects);
            const soft = member.skills.skillsSoft;
            if (soft.leadership > strongLeader) leaders++;
            motivator ||= soft.motivation > strongSoftSkill;
            mediator ||= soft.conflict > strongSoftSkill;
        }
        // The best member per skill counts, so spreading strong students
        // across teams scores higher than stacking them.
        for (const { key, keys, weight } of skillWeights)
            for (const skill of keys) {
                let best = 0;
                for (const member of members) {
                    const values: Record<string, number> = member.skills[key];
                    best = Math.max(
                        best,
                        values[skill] ?? skillScale.defaultValue,
                    );
                }
                value +=
                    weight *
                    scoreWeights.skillAboveMidpoint *
                    Math.max(0, best - skillMidpoint);
            }
        if (motivator) value += scoreWeights.motivator;
        if (mediator) value += scoreWeights.mediator;
        value +=
            scoreWeights.extraLeader *
            Math.max(0, leaders - comfortableLeaders);
        return { unmetAvoids, value };
    }

    return { score };
}

/** Whether changing from `before` to `after` improves the objective. */
export function improvesScore(
    before: TeamScore[],
    after: TeamScore[],
): boolean {
    const sum = (scores: TeamScore[], key: keyof TeamScore) =>
        scores.reduce((total, score) => total + score[key], 0);
    const avoids = sum(after, 'unmetAvoids') - sum(before, 'unmetAvoids');
    if (avoids) return avoids < 0;
    return sum(after, 'value') - sum(before, 'value') > 1e-9;
}
