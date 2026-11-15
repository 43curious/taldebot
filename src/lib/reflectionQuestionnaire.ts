import type { Question, SurveyAudienceSnapshot } from './questionnaires';
import type { Language } from './i18n';
import {
    defaultRubric,
    rubricQuestions,
    type ReflectionRubric,
} from './reflectionRubric';

export const agreementKeys = [
    'team_overall',
    'team_workload',
    'team_communication',
    'team_decisions',
    'team_participation',
] as const;
export type AgreementAnswer =
    1 | 2 | 3 | 4 | 5 | 'cannot_assess' | 'did_not_participate' | null;
export type ActivityCollaborationAnswer = 'yes' | 'no' | 'unsure';
export type ReflectionAssignment = {
    id: number;
    originProjectId: number;
    projectName: string;
    revision: number;
    confirmedAt: string;
    confirmedBy: number | null;
    teams: {
        teamNumber: number;
        members: {
            studentId: number;
            studentName: string;
            snapshot: SurveyAudienceSnapshot;
            initialAssessment?: {
                values: Record<string, number | null>;
                submittedAt: string | null;
            };
        }[];
    }[];
};
export function reflectionQuestions(
    rubric: ReflectionRubric = defaultRubric,
): Question[] {
    const eu = reflectionCopy('eu'),
        en = reflectionCopy('en');
    const choiceOptions = {
        yes: { eu: eu.yes, en: en.yes },
        no: { eu: eu.no, en: en.no },
        unknown: { eu: eu.unknown, en: en.unknown },
    };
    const ratings = [
        [
            'Oro har, talde honetan lan egitea ondo joan da.',
            'Overall, working in this team went well.',
        ],
        ['Lana modu bidezkoan banatu dugu.', 'The work was shared fairly.'],
        [
            'Argi eta lana egiteko garaiz komunikatu gara.',
            'We communicated clearly and in time to do the work.',
        ],
        [
            'Erabakiak eta zailtasunak modu eraikitzailean kudeatu ditugu.',
            'We handled decisions and difficulties constructively.',
        ],
        [
            'Ideiak proposatzeko eta kezkak azaltzeko aukera izan dut.',
            'I felt able to contribute ideas and raise concerns.',
        ],
    ];
    return [
        ...agreementKeys.map((key, i): Question => ({
            type: 'agreement',
            options: {
                anchors: eu.anchors.map((anchor, i) => ({
                    eu: anchor,
                    en: en.anchors[i],
                })),
                cannot_assess: { eu: eu.cannot, en: en.cannot },
                did_not_participate: { eu: eu.absent, en: en.absent },
                unknown: choiceOptions.unknown,
            },
            key,
            label: { eu: ratings[i][0], en: ratings[i][1] },
            explanation: {
                eu: 'Adostasun-eskala · 1–5. Ez da nota akademikoa.',
                en: 'Agreement scale · 1–5. Not an academic grade.',
            },
        })),
        ...rubricQuestions(rubric),
        {
            type: 'activity-collaboration',
            options: {
                ...choiceOptions,
                no: {
                    eu: 'Ez, jarduera honetan ez',
                    en: 'No, not in this activity',
                },
                unsure: { eu: eu.unsure, en: en.unsure },
            },
            key: 'activity_collaboration',
            label: {
                eu: 'Benetan lan egin duzu pertsona honekin jarduera honetan?',
                en: 'Did you actually work with this person on this activity?',
            },
            explanation: {
                eu: 'Erantzunak norabide bakarreko kontuak dira. Esleipenak ez du benetako elkarlana frogatzen. Erantzun gabe uztea ezezaguna da.',
                en: 'These are directed accounts. Assignment does not prove actual collaboration. Unanswered means unknown.',
            },
        },
        {
            type: 'reflection-choice',
            options: choiceOptions,
            key: 'team_mismatch',
            label: {
                eu: 'Jasotako taldea eta benetako lan-antolaketa desberdinak izan dira.',
                en: 'The recorded team did not reflect the actual working arrangement.',
            },
            explanation: {
                eu: 'Horrek ez du gordetako esleipena aldatzen.',
                en: 'This does not change the recorded assignment.',
            },
        },
        {
            type: 'reflection-text',
            key: 'team_mismatch_note',
            label: {
                eu: 'Lan-antolaketari buruzko azalpena (aukerakoa)',
                en: 'Explanation of the working arrangement (optional)',
            },
            explanation: {
                eu: 'Gehienez 1500 karaktere.',
                en: 'Up to 1500 characters.',
            },
        },
        {
            type: 'reflection-text',
            key: 'team_learning',
            label: {
                eu: 'Zer joan da ondo, eta zer aldatuko zenuke hurrengoan? (aukerakoa)',
                en: 'What worked well, and what would you change next time? (optional)',
            },
            explanation: {
                eu: 'Gehienez 1500 karaktere. Ez duzu kide zailik izendatu edo balorazio baxurik justifikatu behar.',
                en: 'Up to 1500 characters. You do not need to name a difficult peer or justify a low rating.',
            },
        },
        {
            type: 'reflection-text',
            key: 'team_contribution',
            label: {
                eu: 'Zer ekarpen egin edo ikasi duzu? (aukerakoa)',
                en: 'What did you contribute or learn? (optional)',
            },
            explanation: {
                eu: 'Gehienez 1500 karaktere.',
                en: 'Up to 1500 characters.',
            },
        },
        {
            type: 'reflection-choice',
            options: choiceOptions,
            key: 'teacher_conversation',
            label: {
                eu: 'Talde-esperientzia honi buruz irakaslearekin pribatuan hitz egin nahi nuke.',
                en: 'I would like to speak privately with the teacher about this team experience.',
            },
            explanation: {
                eu: 'Irakasleak eskaera ikusiko du, gero hitz egiteko. Ez da jakinarazpen automatikorik bidaltzen.',
                en: 'The teacher will see this request for a later conversation. No automatic notification is sent.',
            },
        },
    ];
}
export const reflectionCopy = (lang: Language) =>
    lang === 'en'
        ? {
              anchors: [
                  'Strongly disagree',
                  'Disagree',
                  'Neither agree nor disagree',
                  'Agree',
                  'Strongly agree',
              ],
              unknown: 'Unanswered / unknown',
              cannot: 'Cannot assess',
              absent: 'Did not participate',
              yes: 'Yes',
              no: 'No',
              unsure: 'Unsure',
              privacy:
                  'These are named accounts, visible to your currently responsible teachers and master administrators. Peers cannot read your answers. They are not academic grades.',
              context:
                  'Reviewed assignment; this does not prove actual collaboration.',
          }
        : {
              anchors: [
                  'Erabat desados',
                  'Desados',
                  'Ez ados ez desados',
                  'Ados',
                  'Erabat ados',
              ],
              unknown: 'Erantzunik gabe / ezezaguna',
              cannot: 'Ezin dut baloratu',
              absent: 'Ez dut parte hartu',
              yes: 'Bai',
              no: 'Ez',
              unsure: 'Ez nago ziur',
              privacy:
                  'Izen-abizenekin jasotako kontuak dira: zure egungo irakasle arduradunek eta master administratzaileek ikus ditzakete. Kideek ezin dituzte zure erantzunak irakurri. Ez dira nota akademikoak.',
              context:
                  'Berrikusitako esleipena; honek ez du benetako elkarlana frogatzen.',
          };
export function reflectionTeam(
    snapshot: ReflectionAssignment | null,
    studentId: number,
) {
    return snapshot?.teams.find((team) =>
        team.members.some((member) => member.studentId === studentId),
    );
}
