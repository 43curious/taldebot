import * as XLSX from 'xlsx';
import type { moduleEvaluationSummary } from './moduleEvaluation';

type TeamSummary = ReturnType<typeof moduleEvaluationSummary>[number];
type Cell = string | number | null;

const decimal = (value: number | null) =>
    value === null ? null : Math.round(value * 100) / 100;

// One sheet per team: the quantitative matrix with its indices, then the comments.
export function teamEvaluationSheet(team: TeamSummary): Cell[][] {
    const names = team.members.map((member) => member.studentName);
    const rows: Cell[][] = [
        [`${team.teamNumber}. taldea`],
        [
            `${team.answered}/${team.members.length} erantzun`,
            team.complete
                ? 'Balorazio guztiak jasota'
                : 'Behin-behineko emaitzak',
        ],
        [],
        ['Kuantitatiboa · 1–10'],
        ['Baloratzailea ↓ / Ikaslea →', ...names],
        ...team.matrix.map((row) => [
            row.answered
                ? row.studentName
                : `${row.studentName} (erantzun gabe)`,
            ...row.scores,
        ]),
        [
            'Ikaslearen koefizientea',
            ...team.members.map((member) => decimal(member.mean)),
        ],
        [
            'Delta taldearekiko',
            ...team.members.map((member) => decimal(member.difference)),
        ],
        [
            'Doikuntza · gehienez ±2',
            ...team.members.map((member) => decimal(member.adjustment)),
        ],
        ['Taldearen koefizientea', decimal(team.groupMean)],
    ];
    const skills = team.members[0]?.progress ?? [];
    if (skills.length)
        rows.push(
            [],
            ['Gaitasunen bilakaera · hasiera → amaiera'],
            ['Gaitasuna', ...names],
            ...skills.map((skill, index) => [
                skill.label,
                ...team.members.map((member) => {
                    const value = member.progress[index];
                    if (value.initial === null && value.final === null)
                        return null;
                    return `${value.initial ?? '—'} → ${value.final ?? '—'}`;
                }),
            ]),
        );
    rows.push(
        [],
        ['Kualitatiboa · iruzkinak'],
        ['Ikaslea', 'Nork', 'Iruzkina'],
    );
    const comments = team.members.flatMap((member) =>
        member.comments.map((note) => [
            member.studentName,
            note.own ? 'Autoebaluazioa' : note.authorName,
            note.text,
        ]),
    );
    rows.push(...(comments.length ? comments : [['Iruzkinik ez']]));
    return rows;
}

export function evaluationWorkbook(teams: TeamSummary[]) {
    const workbook = XLSX.utils.book_new();
    for (const team of teams) {
        const sheet = XLSX.utils.aoa_to_sheet(teamEvaluationSheet(team));
        sheet['!cols'] = [
            { wch: 28 },
            ...team.members.map(() => ({ wch: 18 })),
            { wch: 60 },
        ];
        XLSX.utils.book_append_sheet(
            workbook,
            sheet,
            `${team.teamNumber}. taldea`,
        );
    }
    if (!teams.length)
        XLSX.utils.book_append_sheet(
            workbook,
            XLSX.utils.aoa_to_sheet([['Ez dago talderik']]),
            'Taldeak',
        );
    return workbook;
}
