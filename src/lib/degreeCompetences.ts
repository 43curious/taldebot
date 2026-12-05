import { eq } from 'drizzle-orm';
import { classes, degrees, type DegreeCompetence } from '../../db/schema';
import type { DataSession } from './studentIdentity';
import { InputError } from './input';
import type { Question } from './questionnaires';
import { standardQuestions } from './questionnaireDefaults';
import { specialtyKey } from './specialties';

// Teachers write areas in Basque; answers are stored under the existing area prefixes.
const areaWords: Record<string, DegreeCompetence['area']> = {
    narratiboa: 'narrative',
    teknikoa: 'technical',
    kudeaketa: 'management',
};
const areaWord = Object.fromEntries(
    Object.entries(areaWords).map(([word, area]) => [area, word]),
) as Record<DegreeCompetence['area'], string>;

/** One per line: "teknikoa: Ikasgela kudeatzea — azalpen laburra". */
export function parseCompetences(text: string): DegreeCompetence[] {
    const competences: DegreeCompetence[] = [];
    for (const line of text.split('\n')) {
        if (!line.trim()) continue;
        const colon = line.indexOf(':');
        const area = areaWords[line.slice(0, colon).trim().toLowerCase()];
        const [label = '', explanation = ''] = line
            .slice(colon + 1)
            .split(/\s+[—–-]\s+/, 2)
            .map((part) => part.trim());
        const key = specialtyKey(label);
        if (colon < 0 || !area || !key)
            throw new InputError(
                `"${line.trim()}": hasi arloarekin (narratiboa, teknikoa edo kudeaketa), adibidez "teknikoa: Ikasgela kudeatzea — azalpena".`,
            );
        if (competences.some((c) => c.area === area && c.key === key))
            throw new InputError(`"${label}" bi aldiz dago.`);
        competences.push({
            key,
            area,
            label: { eu: label, en: label },
            explanation: { eu: explanation, en: explanation },
        });
    }
    return competences;
}

export const formatCompetences = (competences?: DegreeCompetence[] | null) =>
    (competences ?? [])
        .map(
            (c) =>
                `${areaWord[c.area]}: ${c.label.eu}${c.explanation.eu ? ` — ${c.explanation.eu}` : ''}`,
        )
        .join('\n');

/**
 * The degree's default questionnaire: its own professional competences plus
 * the soft skills shared by every degree. Without a list, the standard set.
 */
export function degreeQuestions(
    competences?: DegreeCompetence[] | null,
): Question[] {
    const standard = standardQuestions();
    if (!competences?.length) return standard;
    const own: Question[] = competences.map((c) => ({
        type: 'skill',
        key: `${c.area}_${c.key}`,
        label: c.label,
        explanation: c.explanation,
    }));
    const shared = standard.filter(
        (q) => q.type !== 'skill' || q.key.startsWith('soft_'),
    );
    const firstSoft = shared.findIndex((q) => q.type === 'skill');
    return [...shared.slice(0, firstSoft), ...own, ...shared.slice(firstSoft)];
}

async function projectCompetences(
    store: DataSession,
    project: { audienceSnapshot: { classId: number } | null },
) {
    const classId = project.audienceSnapshot?.classId;
    const [row] = classId
        ? await store
              .select({ competences: degrees.competences })
              .from(classes)
              .innerJoin(degrees, eq(degrees.id, classes.degreeId))
              .where(eq(classes.id, classId))
        : [];
    return row?.competences;
}

export const degreeHasCompetences = async (
    store: DataSession,
    project: { audienceSnapshot: { classId: number } | null },
) => Boolean((await projectCompetences(store, project))?.length);

/** The default questionnaire for a project's class degree. */
export const projectDefaultQuestions = async (
    store: DataSession,
    project: { audienceSnapshot: { classId: number } | null },
) => degreeQuestions(await projectCompetences(store, project));
