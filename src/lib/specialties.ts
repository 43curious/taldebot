import type { DegreeSpecialty } from '../../db/schema';
import { InputError } from './input';

/** A stable key from a label: "Haur Hezkuntza" → "haur-hezkuntza". */
export const specialtyKey = (label: string) =>
    label
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

export const specialtyLabel = (
    key: string,
    configured?: DegreeSpecialty[] | null,
) =>
    configured?.find((specialty) => specialty.key === key)?.label ??
    key.charAt(0).toUpperCase() + key.slice(1).replace(/-/g, ' ');

/**
 * The specialties a class can use: those its degree defines for its year,
 * plus any already recorded on its students so existing data stays visible.
 */
export function classSpecialties(
    configured: DegreeSpecialty[] | null | undefined,
    year: number,
    recorded: (string | null)[] = [],
) {
    const keys = [
        ...(configured ?? [])
            .filter((specialty) => specialty.years.includes(year))
            .map((specialty) => specialty.key),
        ...recorded.filter((key): key is string => Boolean(key)),
    ];
    return [...new Set(keys)].map((key) => ({
        key,
        label: specialtyLabel(key, configured),
    }));
}

/** One specialty per line: "Sormena: 3, 4". Years are required. */
export function parseSpecialties(text: string): DegreeSpecialty[] {
    const specialties: DegreeSpecialty[] = [];
    for (const line of text.split('\n')) {
        if (!line.trim()) continue;
        const [rawLabel, rawYears = ''] = line.split(':');
        const label = rawLabel.trim();
        const years = [
            ...new Set(
                rawYears
                    .split(/[,\s]+/)
                    .filter(Boolean)
                    .map(Number),
            ),
        ].sort((a, b) => a - b);
        const key = specialtyKey(label);
        if (
            !key ||
            !years.length ||
            years.some(
                (year) => !Number.isInteger(year) || year < 1 || year > 6,
            )
        )
            throw new InputError(
                `"${line.trim()}": idatzi izena eta mailak, adibidez "Sormena: 3, 4".`,
            );
        if (specialties.some((specialty) => specialty.key === key))
            throw new InputError(`"${label}" bi aldiz dago.`);
        specialties.push({ key, label, years });
    }
    return specialties;
}

export const formatSpecialties = (specialties?: DegreeSpecialty[] | null) =>
    (specialties ?? [])
        .map((specialty) => `${specialty.label}: ${specialty.years.join(', ')}`)
        .join('\n');
