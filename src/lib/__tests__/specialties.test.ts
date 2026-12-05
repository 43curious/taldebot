import { expect, it } from 'vitest';
import {
    classSpecialties,
    formatSpecialties,
    parseSpecialties,
} from '../specialties';

it('reads one specialty per line with the years that have it', () => {
    const parsed = parseSpecialties(
        'Sormena: 3, 4\n\nDigitala: 4 3\nHaur Hezkuntza: 2',
    );
    expect(parsed).toEqual([
        { key: 'sormena', label: 'Sormena', years: [3, 4] },
        { key: 'digitala', label: 'Digitala', years: [3, 4] },
        { key: 'haur-hezkuntza', label: 'Haur Hezkuntza', years: [2] },
    ]);
    expect(parseSpecialties(formatSpecialties(parsed))).toEqual(parsed);
    for (const bad of ['Sormena', 'Sormena: 0', ': 3', 'A: 3\na: 4'])
        expect(() => parseSpecialties(bad)).toThrow();
});

it('offers a class only its year’s specialties, keeping ones already recorded', () => {
    const audiovisual = parseSpecialties('Sormena: 3, 4\nDigitala: 3, 4');
    expect(classSpecialties(audiovisual, 1)).toEqual([]);
    expect(classSpecialties(audiovisual, 3).map((s) => s.label)).toEqual([
        'Sormena',
        'Digitala',
    ]);
    // Unconfigured degrees still show what the roster already records.
    expect(classSpecialties(null, 2, ['sormena', null, 'sormena'])).toEqual([
        { key: 'sormena', label: 'Sormena' },
    ]);
});
