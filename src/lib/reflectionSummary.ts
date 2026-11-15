import type { ReflectionAssignment } from './reflectionQuestionnaire';
import type { Question, QuestionAnswers } from './questionnaires';
import { isModuleEvaluation, moduleEvaluationRows } from './moduleEvaluation';

type Response = { studentId: number; answers: QuestionAnswers };
export function reportsNonParticipation(
    questions: Question[],
    answers: QuestionAnswers,
) {
    const asked = questions.filter((q) => q.type === 'agreement');
    return (
        asked.length > 0 &&
        asked.every((q) => answers[q.key] === 'did_not_participate')
    );
}
const isRating = (value: unknown): value is number =>
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 5;
function scoreMean(values: (number | null)[]) {
    const available = values.filter((value): value is number => value !== null);
    return {
        mean: available.length
            ? available.reduce((sum, value) => sum + value, 0) /
              available.length
            : null,
        valid: available.length,
    };
}
export function ratingStatistics(values: unknown[]) {
    const ratings = values.filter(isRating);
    return {
        mean: ratings.length
            ? ratings.reduce((sum, value) => sum + value, 0) / ratings.length
            : null,
        valid: ratings.length,
        min: ratings.length ? Math.min(...ratings) : null,
        max: ratings.length ? Math.max(...ratings) : null,
    };
}
function peerAnswer(response: Response, key: string, studentId: number) {
    const value = response.answers[key];
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value[String(studentId)]
        : null;
}

// A weighted total requires every criterion. Partial assessments remain visible by criterion.
function weightedRating(criteria: { weight: number; value: unknown }[]) {
    if (!criteria.length) return null;
    let total = 0,
        weight = 0;
    for (const criterion of criteria) {
        if (!isRating(criterion.value)) return null;
        total += criterion.value * criterion.weight;
        weight += criterion.weight;
    }
    return total / weight;
}
export function reflectionSummary(
    snapshot: ReflectionAssignment,
    questions: Question[],
    responses: Response[],
) {
    const rubric = questions.filter((q) => q.type === 'self-rating');
    return snapshot.teams.map((team) => {
        const ids = new Set(team.members.map((member) => member.studentId));
        const answered = responses.filter((response) =>
            ids.has(response.studentId),
        );
        const members = team.members.map((member) => {
            const own = answered.find(
                (response) => response.studentId === member.studentId,
            );
            const others = answered.filter(
                (response) => response.studentId !== member.studentId,
            );
            const criteria = rubric.map((question) => {
                const peerQuestion = questions.find(
                    (q) =>
                        q.type === 'peer-rating' &&
                        q.criterion === question.criterion,
                );
                return {
                    key: question.criterion,
                    label: question.criterionLabel.eu,
                    weight: question.weight,
                    self: ratingStatistics([own?.answers[question.key]]).mean,
                    peer: ratingStatistics(
                        others.map((response) =>
                            peerQuestion
                                ? peerAnswer(
                                      response,
                                      peerQuestion.key,
                                      member.studentId,
                                  )
                                : null,
                        ),
                    ),
                };
            });
            const self = weightedRating(
                criteria.map((c) => ({ weight: c.weight, value: c.self })),
            );
            const received = others
                .map((response) =>
                    weightedRating(
                        rubric.map((question) => {
                            const peerQuestion = questions.find(
                                (q) =>
                                    q.type === 'peer-rating' &&
                                    q.criterion === question.criterion,
                            );
                            return {
                                weight: question.weight,
                                value: peerQuestion
                                    ? peerAnswer(
                                          response,
                                          peerQuestion.key,
                                          member.studentId,
                                      )
                                    : null,
                            };
                        }),
                    ),
                )
                .filter((value): value is number => value !== null);
            const peer = received.length
                ? received.reduce((sum, value) => sum + value, 0) /
                  received.length
                : null;
            return {
                ...member,
                answered: Boolean(own),
                self,
                peer,
                gap: self !== null && peer !== null ? self - peer : null,
                received: received.length,
                expected: team.members.length - 1,
                criteria,
            };
        });
        return {
            teamNumber: team.teamNumber,
            members,
            answered: answered.length,
            eligible: team.members.length,
            self: scoreMean(members.map((member) => member.self)),
            peer: scoreMean(members.map((member) => member.peer)),
            overall: ratingStatistics(
                answered.map((r) => r.answers.team_overall),
            ),
            dimensions: questions
                .filter((q) => q.type === 'agreement')
                .map((q) => ({
                    key: q.key,
                    label: q.label.eu,
                    ...ratingStatistics(answered.map((r) => r.answers[q.key])),
                })),
            conversations: answered.filter(
                (r) => r.answers.teacher_conversation === 'yes',
            ).length,
            mismatches: answered.filter(
                (r) => r.answers.team_mismatch === 'yes',
            ).length,
        };
    });
}

export function reflectionAssessmentRows(
    snapshot: ReflectionAssignment,
    questions: Question[],
    responses: Response[],
) {
    if (isModuleEvaluation(questions))
        return moduleEvaluationRows(snapshot, questions, responses);
    return reflectionSummary(snapshot, questions, responses).flatMap((team) =>
        team.members.flatMap((member) =>
            member.criteria.map((criterion) => ({
                Jarduera: snapshot.projectName,
                'Esleipenaren IDa': snapshot.id,
                Berrikuspena: snapshot.revision,
                Taldea: team.teamNumber,
                'Ikaslearen IDa': member.studentId,
                Ikaslea: member.studentName,
                Erantzunda: member.answered ? 'Bai' : 'Ez',
                Irizpidea: criterion.label,
                'Pisua (%)': criterion.weight,
                'Autoebaluazioa (1–5)': criterion.self ?? '',
                'Koebaluazioa (1–5)': criterion.peer.mean ?? '',
                'Irizpideko kide-balorazioak': criterion.peer.valid,
                'Autoebaluazio haztatua (1–5)': member.self ?? '',
                'Koebaluazio haztatua (1–5)': member.peer ?? '',
                'Auto − koebaluazioa': member.gap ?? '',
                'Jasotako errubrika osoak': member.received,
                'Espero diren errubrikak': member.expected,
                'Taldearen balorazio orokorra (1–5)': team.overall.mean ?? '',
                'Taldearen balorazio orokorreko erantzunak': team.overall.valid,
                'Taldearen autoebaluazioa (1–5)': team.self.mean ?? '',
                'Taldearen koebaluazioa (1–5)': team.peer.mean ?? '',
            })),
        ),
    );
}
