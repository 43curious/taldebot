import { expect, it } from 'vitest';
import {
    degreeQuestions,
    formatCompetences,
    parseCompetences,
} from '../degreeCompetences';
import { standardQuestions } from '../questionnaires';

it('replaces only the professional skills with the degree’s own competences', () => {
    const competences = parseCompetences(
        'teknikoa: Ikasgela kudeatzea — Taldea antolatu eta entzun\nkudeaketa: Plangintza didaktikoa',
    );
    expect(competences[0]).toMatchObject({
        key: 'ikasgela-kudeatzea',
        area: 'technical',
        explanation: { eu: 'Taldea antolatu eta entzun' },
    });
    expect(parseCompetences(formatCompetences(competences))).toEqual(
        competences,
    );
    const skills = degreeQuestions(competences)
        .filter((q) => q.type === 'skill')
        .map((q) => q.key);
    expect(skills.slice(0, 2)).toEqual([
        'technical_ikasgela-kudeatzea',
        'management_plangintza-didaktikoa',
    ]);
    // Soft skills stay shared; the audiovisual ones are gone.
    expect(skills).toContain('soft_listening');
    expect(skills).not.toContain('technical_camera');
    expect(degreeQuestions(null)).toEqual(standardQuestions());
    for (const bad of ['Ikasgela', 'artea: Marrazkia', 'teknikoa:'])
        expect(() => parseCompetences(bad)).toThrow();
});
