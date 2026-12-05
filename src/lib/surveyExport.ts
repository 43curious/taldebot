import type { requireSurvey } from './surveyCollections';
import type { surveyResponses, questionnaireVersions } from '../../db/schema';
import { entryLabel } from './entryProvenance';
import { reflectionTeam } from './reflectionQuestionnaire';
import { InputError } from './input';
import { teacherVisibleQuestions } from './studentPrivacy';

export function surveyExportRows(
    context: Awaited<ReturnType<typeof requireSurvey>>,
    responses: (typeof surveyResponses.$inferSelect)[],
    versions: (typeof questionnaireVersions.$inferSelect)[],
) {
    const { survey, audience } = context;
    return responses.flatMap((response) => {
        const version = versions.find((row) => row.id === response.versionId);
        const person = audience.find(
            (row) => row.studentId === response.studentId,
        );
        if (!version || !person)
            throw new InputError(
                'Erantzunaren jatorria berrikusi behar da.',
                409,
            );
        const team = reflectionTeam(
            survey.assignmentSnapshot,
            person.studentId,
        );
        return teacherVisibleQuestions(version.questions).map((question) => {
            const answer = response.answers[question.key];
            const peers =
                question.type === 'activity-collaboration' ||
                question.type === 'peer-rating' ||
                question.type === 'peer-score' ||
                question.type === 'peer-comment'
                    ? (team?.members
                          .filter((p) => p.studentId !== person.studentId)
                          .map((p) => p.studentId) ?? [])
                    : question.type === 'preference' && Array.isArray(answer)
                      ? answer
                      : question.type === 'collaboration' &&
                          answer &&
                          typeof answer === 'object' &&
                          !Array.isArray(answer)
                        ? Object.keys(answer).map(Number)
                        : [];
            const exportedAnswer =
                question.type === 'activity-collaboration' ||
                question.type === 'peer-rating' ||
                question.type === 'peer-score' ||
                question.type === 'peer-comment'
                    ? Object.fromEntries(
                          peers.map((id) => [
                              String(id),
                              answer &&
                              typeof answer === 'object' &&
                              !Array.isArray(answer)
                                  ? (answer[String(id)] ?? null)
                                  : null,
                          ]),
                      )
                    : (answer ?? null);
            return {
                'Ikaslearen IDa': person.studentId,
                Ikaslea: person.studentName,
                Inkesta: survey.name,
                'Inkestaren IDa': survey.id,
                'Inkesta mota': survey.kind,
                'Hasiera-data': survey.launchedAt,
                'Itxiera-data': survey.closedAt ?? '',
                Jarduera: survey.projectName ?? '',
                'Jatorrizko jardueraren IDa': survey.originProjectId ?? '',
                'Esleipenaren IDa': survey.assignmentId ?? '',
                'Esleipenaren berrikuspena':
                    survey.assignmentSnapshot?.revision ?? '',
                'Esleipenaren data':
                    survey.assignmentSnapshot?.confirmedAt ?? '',
                'Esleipena berretsi duen irakaslea':
                    survey.assignmentSnapshot?.confirmedBy ?? '',
                Taldea: team?.teamNumber ?? '',
                'Berrikusitako kideak JSON': team
                    ? JSON.stringify(
                          team.members.map((m) => ({
                              studentId: m.studentId,
                              name: m.studentName,
                          })),
                      )
                    : '',
                Klasea: person.snapshot.className,
                Maila: person.snapshot.year,
                Espezialitatea: person.snapshot.division ?? '',
                Ikasturtea: survey.academicPeriod,
                'Galdera-sorta': `questionnaire-${version.questionnaireId}/v${version.version}`,
                'Jasotze-data': response.submittedAt,
                'Erantzunaren jatorria': entryLabel(response.entryProvenance),
                'Sartu duen irakaslearen IDa':
                    response.entryProvenance?.kind === 'teacher'
                        ? response.entryProvenance.teacherId
                        : '',
                'Sartu duen irakaslea':
                    response.entryProvenance?.kind === 'teacher'
                        ? response.entryProvenance.teacherName
                        : '',
                'Galdera gakoa': question.key,
                'Galdera mota': question.type,
                'Irizpidearen pisua (%)':
                    'weight' in question ? question.weight : '',
                'Galdera EU': question.label.eu,
                'Galdera EN': question.label.en,
                'Aukeren testua JSON':
                    'options' in question
                        ? JSON.stringify(question.options)
                        : '',
                'Azalpena EU': question.explanation.eu,
                'Azalpena EN': question.explanation.en,
                Eskala:
                    question.type === 'self-score' ||
                    question.type === 'peer-score'
                        ? '1–10 (ekarpena / contribution)'
                        : question.type === 'skill'
                          ? '1–10 (autoebaluazioa)'
                          : question.type === 'agreement'
                            ? '1–5 (adostasuna / agreement)'
                            : question.type === 'self-rating' ||
                                question.type === 'peer-rating'
                              ? '1–5 (maiztasuna / frequency)'
                              : '',
                'Erantzunen esanahia':
                    question.type === 'agreement' ||
                    question.type === 'self-rating' ||
                    question.type === 'peer-rating'
                        ? JSON.stringify({
                              anchors: {
                                  eu: question.options.anchors.map((a) => a.eu),
                                  en: question.options.anchors.map((a) => a.en),
                              },
                              cannot_assess:
                                  'Ezin dut baloratu / Cannot assess',
                              did_not_participate:
                                  'Ez dut parte hartu / Did not participate',
                              null: 'Erantzunik gabe / Unknown',
                          })
                        : question.type === 'activity-collaboration'
                          ? 'yes: jarduera honetan bai / yes in this activity; no: jarduera honetan ez / not in this activity; unsure: ez nago ziur / unsure; null: erantzunik gabe / unknown'
                          : question.type === 'reflection-choice'
                            ? 'yes: bai; no: ez; null: erantzunik gabe / unknown'
                            : '',
                'Erantzuna JSON': JSON.stringify(exportedAnswer),
                'Kideen izenak': peers
                    .map(
                        (id) =>
                            audience.find((p) => p.studentId === id)
                                ?.studentName ?? 'Ikasle historikoa',
                    )
                    .join('; '),
            };
        });
    });
}
