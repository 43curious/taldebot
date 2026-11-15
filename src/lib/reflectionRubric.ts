import { z } from 'zod';
import type { Question } from './questionnaires';
import { InputError } from './input';

export const rubricCriteria = [
    {
        id: 'responsibility',
        label: { eu: 'Ardura', en: 'Responsibility' },
        self: {
            eu: 'Nire konpromisoak eta epeak bete ditut.',
            en: 'I met my commitments and deadlines.',
        },
        peer: {
            eu: 'Bere konpromisoak eta epeak bete ditu.',
            en: 'They met their commitments and deadlines.',
        },
    },
    {
        id: 'contribution',
        label: { eu: 'Ekarpena', en: 'Contribution' },
        self: {
            eu: 'Proiektua aurrera eramateko lan erabilgarria egin dut.',
            en: 'I contributed useful work to move the project forward.',
        },
        peer: {
            eu: 'Proiektua aurrera eramateko lan erabilgarria egin du.',
            en: 'They contributed useful work to move the project forward.',
        },
    },
    {
        id: 'listening',
        label: {
            eu: 'Entzutea eta lankidetza',
            en: 'Listening and cooperation',
        },
        self: {
            eu: 'Besteen ideiak entzun eta kideei lagundu diet.',
            en: 'I listened to others’ ideas and supported my teammates.',
        },
        peer: {
            eu: 'Besteen ideiak entzun eta kideei lagundu die.',
            en: 'They listened to others’ ideas and supported their teammates.',
        },
    },
    {
        id: 'initiative',
        label: { eu: 'Ekimena', en: 'Initiative' },
        self: {
            eu: 'Arazoen aurrean irtenbideak proposatu ditut.',
            en: 'I proposed solutions when problems arose.',
        },
        peer: {
            eu: 'Arazoen aurrean irtenbideak proposatu ditu.',
            en: 'They proposed solutions when problems arose.',
        },
    },
] as const;
export const criterionId = z.enum([
    'responsibility',
    'contribution',
    'listening',
    'initiative',
]);
export const rubricSchema = z
    .array(
        z.object({
            criterion: criterionId,
            weight: z.number().int().min(1).max(100),
        }),
    )
    .min(1)
    .max(4)
    .superRefine((rubric, ctx) => {
        if (new Set(rubric.map((c) => c.criterion)).size !== rubric.length)
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: 'Irizpideak ezin dira bikoiztu.',
            });
        if (rubric.reduce((sum, c) => sum + c.weight, 0) !== 100)
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: 'Pisuen baturak %100 izan behar du.',
            });
    });
export type ReflectionRubric = z.infer<typeof rubricSchema>;
export const defaultRubric: ReflectionRubric = rubricCriteria.map((c) => ({
    criterion: c.id,
    weight: 25,
}));
export const ratingAnswerSchema = z
    .union([
        z.union([
            z.literal(1),
            z.literal(2),
            z.literal(3),
            z.literal(4),
            z.literal(5),
        ]),
        z.enum(['cannot_assess', 'did_not_participate']),
    ])
    .nullable();

// The wording and weights live in the launched questionnaire, so later changes cannot rewrite results.
export function rubricQuestions(input: ReflectionRubric): Question[] {
    const rubric = rubricSchema.parse(input);
    const anchors = [
        { eu: 'Inoiz ez', en: 'Never' },
        { eu: 'Gutxitan', en: 'Rarely' },
        { eu: 'Batzuetan', en: 'Sometimes' },
        { eu: 'Askotan', en: 'Often' },
        { eu: 'Beti', en: 'Always' },
    ];
    return (['self-rating', 'peer-rating'] as const).flatMap((type) =>
        rubric.map(({ criterion, weight }): Question => {
            const definition = rubricCriteria.find((c) => c.id === criterion)!;
            const self = type === 'self-rating';
            return {
                type,
                key: `${self ? 'self' : 'peer'}_${criterion}`,
                criterion,
                criterionLabel: definition.label,
                weight,
                label: self ? definition.self : definition.peer,
                explanation: {
                    eu: `${definition.label.eu} · Pisua: %${weight}. Baloratu proiektu honetan ikusitakoa.`,
                    en: `${definition.label.en} · Weight: ${weight}%. Assess what you observed in this project.`,
                },
                options: {
                    anchors,
                    cannot_assess: {
                        eu: 'Ezin dut baloratu',
                        en: 'Cannot assess',
                    },
                    did_not_participate: self
                        ? {
                              eu: 'Ez dut parte hartu',
                              en: 'I did not participate',
                          }
                        : {
                              eu: 'Ez du parte hartu',
                              en: 'They did not participate',
                          },
                    unknown: { eu: 'Erantzunik gabe', en: 'Unanswered' },
                },
            };
        }),
    );
}

export function rubricFromForm(form: FormData): ReflectionRubric {
    const result = rubricSchema.safeParse(
        form.getAll('criterion').map((criterion) => ({
            criterion,
            weight: Number(form.get(`weight_${criterion}`)),
        })),
    );
    if (!result.success)
        throw new InputError(
            'Hautatu gutxienez irizpide bat. Pisuak 1–100 arteko zenbaki osoak izan behar dira, eta baturak %100.',
        );
    return result.data;
}
