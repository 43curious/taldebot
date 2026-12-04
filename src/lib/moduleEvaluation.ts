import { standardQuestions } from './questionnaireDefaults';
import type { Question, QuestionAnswers } from './questionnaires';
import type { ReflectionAssignment } from './reflectionQuestionnaire';

export const isModuleEvaluation = (questions: Question[]) =>
    questions.some((q) => q.type === 'self-score' || q.type === 'peer-score');

// Existing launched versions keep their rubric. Future evaluations use the simpler model.
export function moduleEvaluationQuestions(
    preparation: Question[] = standardQuestions(),
    saved?: Question[],
): Question[] {
    if (
        saved &&
        !saved.some(
            (q) =>
                q.type === 'self-rating' ||
                q.type === 'peer-rating' ||
                q.type === 'agreement',
        )
    )
        return saved;
    return [
        ...preparation.filter((q) => q.type === 'skill'),
        {
            type: 'self-score',
            key: 'overall_self',
            label: {
                eu: 'Nola baloratzen duzu zure ekarpena talde-lanean?',
                en: 'How do you rate your contribution to the team’s work?',
            },
            explanation: {
                eu: 'Baloratu 1etik 10era zure lana, ardura eta lankidetza modulu osoan. 1: oso ekarpen txikia; 10: ekarpen bikaina. Irizpide bera erabili zeure burua eta kideak baloratzeko.',
                en: 'Rate your work, responsibility and collaboration throughout the module from 1 to 10. 1: very little contribution; 10: excellent contribution. Use the same standard for yourself and your teammates.',
            },
        },
        {
            type: 'peer-score',
            key: 'overall_peers',
            label: {
                eu: 'Nola baloratzen duzu taldekide bakoitzaren ekarpena?',
                en: 'How do you rate each teammate’s contribution?',
            },
            explanation: {
                eu: 'Baloratu kide bakoitza 1etik 10era, modulu osoko lana, ardura eta lankidetza kontuan hartuta. 1: oso ekarpen txikia; 10: ekarpen bikaina. Ezin baduzu baloratu, utzi erantzunik gabe.',
                en: 'Rate each teammate from 1 to 10 for their work, responsibility and collaboration throughout the module. 1: very little contribution; 10: excellent contribution. Leave unanswered if you cannot assess them.',
            },
        },
        ...(saved?.filter((q) => q.type === 'text') ?? []),
    ];
}

export const evaluationScore = (value: unknown): number | null =>
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 10
        ? value
        : null;
const mean = (values: (number | null)[]) => {
    const known = values.filter((v): v is number => v !== null);
    return known.length
        ? known.reduce((sum, v) => sum + v, 0) / known.length
        : null;
};
type Response = { studentId: number; answers: QuestionAnswers };

// Rows are evaluators; columns are recipients. Missing ratings never count as zero.
export function moduleEvaluationSummary(
    snapshot: ReflectionAssignment,
    questions: Question[],
    responses: Response[],
) {
    const skills = questions.filter((q) => q.type === 'skill');
    const hasSelf = questions.some((q) => q.type === 'self-score');
    const hasPeers = questions.some((q) => q.type === 'peer-score');
    return snapshot.teams.map((team) => {
        const matrix = team.members.map((evaluator) => {
            const response = responses.find(
                (r) => r.studentId === evaluator.studentId,
            );
            const peers = response?.answers.overall_peers;
            return {
                ...evaluator,
                answered: Boolean(response),
                scores: team.members.map((recipient) =>
                    evaluationScore(
                        recipient.studentId === evaluator.studentId
                            ? hasSelf
                                ? response?.answers.overall_self
                                : null
                            : hasPeers &&
                                peers &&
                                typeof peers === 'object' &&
                                !Array.isArray(peers)
                              ? peers[String(recipient.studentId)]
                              : null,
                    ),
                ),
            };
        });
        const members = team.members.map((member, column) => {
            const response = responses.find(
                (r) => r.studentId === member.studentId,
            );
            const scores = matrix.map((row) => row.scores[column]);
            return {
                ...member,
                self: matrix[column].scores[column],
                peer: mean(
                    matrix
                        .filter((_, row) => row !== column)
                        .map((row) => row.scores[column]),
                ),
                mean: mean(scores),
                received: scores.filter((v) => v !== null).length,
                expected:
                    (hasSelf ? 1 : 0) +
                    (hasPeers ? team.members.length - 1 : 0),
                progress: skills.map((question) => {
                    const initial = evaluationScore(
                        member.initialAssessment?.values[question.key],
                    );
                    const final = evaluationScore(
                        response?.answers[question.key],
                    );
                    return {
                        key: question.key,
                        label: question.label.eu,
                        initial,
                        final,
                        change:
                            initial !== null && final !== null
                                ? final - initial
                                : null,
                    };
                }),
            };
        });
        // Give each recipient equal weight, even while response coverage is uneven.
        const groupMean = mean(members.map((member) => member.mean));
        return {
            teamNumber: team.teamNumber,
            matrix,
            groupMean,
            answered: matrix.filter((row) => row.answered).length,
            complete: members.every(
                (member) =>
                    member.expected > 0 && member.received === member.expected,
            ),
            members: members.map((member) => {
                const difference =
                    member.mean !== null && groupMean !== null
                        ? member.mean - groupMean
                        : null;
                return {
                    ...member,
                    difference,
                    adjustment:
                        difference === null
                            ? null
                            : Math.max(-2, Math.min(2, difference)),
                };
            }),
        };
    });
}

export function moduleEvaluationRows(
    snapshot: ReflectionAssignment,
    questions: Question[],
    responses: Response[],
) {
    const evaluators = snapshot.teams.flatMap((team) => team.members);
    return moduleEvaluationSummary(snapshot, questions, responses).flatMap(
        (team) =>
            team.members.map((member, column) => ({
                Jarduera: snapshot.projectName,
                Taldea: team.teamNumber,
                'Ikaslearen IDa': member.studentId,
                Ikaslea: member.studentName,
                ...Object.fromEntries(
                    evaluators.map((evaluator) => [
                        `${evaluator.studentName} (#${evaluator.studentId}) → balorazioa (1–10)`,
                        team.matrix.find(
                            (row) => row.studentId === evaluator.studentId,
                        )?.scores[column] ?? '',
                    ]),
                ),
                'Autoebaluazioa (1–10)': member.self ?? '',
                'Kideen batezbestekoa (1–10)': member.peer ?? '',
                'Ikaslearen batezbestekoa (1–10)': member.mean ?? '',
                'Taldearen batezbestekoa (1–10)': team.groupMean ?? '',
                'Aldea taldearekiko': member.difference ?? '',
                'Doikuntza (−2…+2)': member.adjustment ?? '',
                'Jasotako balorazioak': member.received,
                'Espero diren balorazioak': member.expected,
                'Behin-behinekoa': team.complete ? 'Ez' : 'Bai',
                ...Object.fromEntries(
                    member.progress.flatMap((skill) => [
                        [
                            `${skill.label} (${skill.key}) · hasiera`,
                            skill.initial ?? '',
                        ],
                        [
                            `${skill.label} (${skill.key}) · amaiera`,
                            skill.final ?? '',
                        ],
                        [
                            `${skill.label} (${skill.key}) · bilakaera`,
                            skill.change ?? '',
                        ],
                    ]),
                ),
            })),
    );
}
