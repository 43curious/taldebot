import { z } from 'zod';
import { localizedSkillGroups } from './skills';
import type {
    AgreementAnswer,
    ActivityCollaborationAnswer,
} from './reflectionQuestionnaire';
import { criterionId } from './reflectionRubric';

export { standardQuestions } from './questionnaireDefaults';

const wording = z.object({
    eu: z.string().trim().min(1).max(500),
    en: z.string().trim().min(1).max(500),
});
const explanation = z.object({
    eu: z.string().max(3000),
    en: z.string().max(3000),
});
const skillNames = localizedSkillGroups('eu').flatMap((group) =>
    group.skills.map((skill) => skill.name),
);
const ratingOptions = z.object({
    anchors: z.array(wording).length(5),
    cannot_assess: wording,
    did_not_participate: wording,
    unknown: wording,
});
export const questionSchema = z.discriminatedUnion('type', [
    z.object({
        type: z.literal('self-score'),
        key: z.literal('overall_self'),
        label: wording,
        explanation,
    }),
    z.object({
        type: z.literal('peer-score'),
        key: z.literal('overall_peers'),
        label: wording,
        explanation,
    }),
    // Written comments beside the 1–10 scores: one about oneself and one per
    // captured teammate. Named and teacher-private, like the scores.
    z.object({
        type: z.literal('self-comment'),
        key: z.literal('overall_self_note'),
        label: wording,
        explanation,
    }),
    z.object({
        type: z.literal('peer-comment'),
        key: z.literal('overall_peers_note'),
        label: wording,
        explanation,
    }),
    z.object({
        type: z.literal('text'),
        key: z.string().regex(/^custom_[a-zA-Z0-9_-]{1,60}$/),
        label: wording,
        explanation,
    }),
    z.object({
        type: z.literal('self-rating'),
        key: z
            .string()
            .regex(/^self_(responsibility|contribution|listening|initiative)$/),
        criterion: criterionId,
        criterionLabel: wording,
        weight: z.number().int().min(1).max(100),
        label: wording,
        explanation,
        options: ratingOptions,
    }),
    z.object({
        type: z.literal('peer-rating'),
        key: z
            .string()
            .regex(/^peer_(responsibility|contribution|listening|initiative)$/),
        criterion: criterionId,
        criterionLabel: wording,
        weight: z.number().int().min(1).max(100),
        label: wording,
        explanation,
        options: ratingOptions,
    }),
    z.object({
        type: z.literal('skill'),
        key: z
            .string()
            .refine((key) =>
                skillNames.includes(key as (typeof skillNames)[number]),
            ),
        label: wording,
        explanation,
    }),
    z.object({
        type: z.literal('preference'),
        key: z.enum(['comfort', 'preferWith', 'preferAvoid']),
        label: wording,
        explanation,
    }),
    z.object({
        type: z.literal('collaboration'),
        key: z.literal('collaboration'),
        label: wording,
        explanation,
    }),
    z.object({
        type: z.literal('agreement'),
        options: z.object({
            anchors: z.array(wording).length(5),
            cannot_assess: wording,
            did_not_participate: wording,
            unknown: wording,
        }),
        key: z.enum([
            'team_overall',
            'team_workload',
            'team_communication',
            'team_decisions',
            'team_participation',
        ]),
        label: wording,
        explanation,
    }),
    z.object({
        type: z.literal('activity-collaboration'),
        options: z.object({
            yes: wording,
            no: wording,
            unsure: wording,
            unknown: wording,
        }),
        key: z.literal('activity_collaboration'),
        label: wording,
        explanation,
    }),
    z.object({
        type: z.literal('reflection-text'),
        key: z.enum([
            'team_mismatch_note',
            'team_learning',
            'team_contribution',
        ]),
        label: wording,
        explanation,
    }),
    z.object({
        type: z.literal('reflection-choice'),
        options: z.object({ yes: wording, no: wording, unknown: wording }),
        key: z.enum(['team_mismatch', 'teacher_conversation']),
        label: wording,
        explanation,
    }),
]);
export const questionnaireSchema = z.object({
    name: z.string().trim().min(1).max(120),
    questions: z
        .array(questionSchema)
        .min(1)
        .max(30)
        .refine(
            (questions) =>
                new Set(questions.map((q) => q.key)).size === questions.length,
            'Galderak ezin dira bikoiztu.',
        ),
});
export type Question = z.infer<typeof questionSchema>;
export type QuestionAnswers = Record<
    string,
    | number
    | null
    | number[]
    | string
    | AgreementAnswer
    | Record<
          string,
          | 'worked'
          | 'never'
          | ActivityCollaborationAnswer
          | AgreementAnswer
          | number
          // A teammate comment.
          | string
      >
>;
export type SurveyAudienceSnapshot = {
    className: string;
    year: number;
    division: string | null;
    groupIds: number[];
    groupNames: string[];
};
