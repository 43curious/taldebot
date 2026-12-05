import { indexPairHistory, type PairHistory } from './pairHistory';
import type { Skills } from './skills';
import { teamScorer, type TeamScore } from './teamScore';
import type { HistoryMode } from './trackingTypes';
export interface StudentData {
    id: number;
    name: string;
    skills: Skills;
    preferWith: number[];
    preferAvoid: number[];
    comfort: number[];
    /** Used by the v1 matcher; survey formation removes absent students. */
    isExcluded: boolean;
}

export interface Team {
    teamNumber: number;
    memberIds: number[];
    members: StudentData[];
    justification: string;
}

// Greedy placement on the shared team objective. Each student joins the team
// where adding them changes the objective most favourably; the swap search in
// surveyFormation then improves the result with the same objective.
export function createTeams(
    students: StudentData[],
    numTeams: number,
    projectType: string,
    history: PairHistory[],
    historyMode: HistoryMode = 'variety',
): Team[] {
    const baseSize = Math.floor(students.length / numTeams);
    const extraStudents = students.length % numTeams;
    const teamSizes = Array.from({ length: numTeams }, (_, i) =>
        i < extraStudents ? baseSize + 1 : baseSize,
    );
    const teams: Team[] = Array.from({ length: numTeams }, (_, i) => ({
        teamNumber: i + 1,
        memberIds: [],
        members: [],
        justification: '',
    }));
    const { score } = teamScorer(students, projectType, history, historyMode);
    const scores = teams.map(() => score([]));

    // Place the most constrained students first, while every team has room.
    const partnerships = indexPairHistory(history);
    const incomingAvoids = new Map<number, number>();
    for (const student of students)
        for (const peer of new Set(student.preferAvoid))
            incomingAvoids.set(peer, (incomingAvoids.get(peer) ?? 0) + 1);
    const constraints = (student: StudentData) =>
        (partnerships.get(student.id)?.size ?? 0) +
        student.preferAvoid.length +
        (incomingAvoids.get(student.id) ?? 0);
    const order = [...students].sort((a, b) => constraints(b) - constraints(a));

    for (const student of order) {
        let best: { index: number; avoids: number; value: number } | undefined;
        for (const [index, team] of teams.entries()) {
            const space = teamSizes[index] - team.memberIds.length;
            if (!space) continue;
            const next: TeamScore = score([...team.memberIds, student.id]);
            const avoids = next.unmetAvoids - scores[index].unmetAvoids;
            const value = next.value - scores[index].value;
            // Ties go to the team with more room, so early students spread out.
            const better =
                !best ||
                avoids < best.avoids ||
                (avoids === best.avoids &&
                    (value > best.value + 1e-9 ||
                        (Math.abs(value - best.value) <= 1e-9 &&
                            space >
                                teamSizes[best.index] -
                                    teams[best.index].memberIds.length)));
            if (better) best = { index, avoids, value };
        }
        const team = teams[best!.index];
        team.memberIds.push(student.id);
        team.members.push(student);
        scores[best!.index] = score(team.memberIds);
    }

    for (const team of teams) {
        const avgSkills = calculateAvgSkills(team.members);
        team.justification = `Team ${team.teamNumber} summary: ${Object.entries(
            avgSkills,
        )
            .map(([cat, val]) => `${cat}: ${val.toFixed(1)}`)
            .join(', ')}.`;
    }
    return teams;
}

function calculateAvgSkills(members: StudentData[]) {
    if (members.length === 0) return {};
    const totals: Record<string, number> = {
        narrative: 0,
        technical: 0,
        management: 0,
        soft: 0,
    };
    for (const m of members) {
        totals.narrative +=
            Object.values(m.skills.skillsNarrative).reduce((a, b) => a + b, 0) /
            4;
        totals.technical +=
            Object.values(m.skills.skillsTechnical).reduce((a, b) => a + b, 0) /
            3;
        totals.management +=
            Object.values(m.skills.skillsManagement).reduce(
                (a, b) => a + b,
                0,
            ) / 2;
        totals.soft +=
            Object.values(m.skills.skillsSoft).reduce((a, b) => a + b, 0) / 6;
    }
    return {
        narrative: totals.narrative / members.length,
        technical: totals.technical / members.length,
        management: totals.management / members.length,
        soft: totals.soft / members.length,
    };
}
