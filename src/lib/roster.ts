import Papa from 'papaparse';

interface RosterMember {
    name: string;
    email: string | null;
}

const headerWords = {
    name: [
        'izena',
        'name',
        'nombre',
        'ikaslea',
        'izen-abizenak',
        'full name',
        'nombre completo',
        'first name',
    ],
    surname: [
        'abizenak',
        'abizena',
        'apellidos',
        'apellido',
        'surname',
        'last name',
    ],
    email: [
        'email',
        'emaila',
        'e-mail',
        'e-posta',
        'posta',
        'mail',
        'correo',
        'correo electrónico',
        'helbide elektronikoa',
    ],
};
type Column = keyof typeof headerWords;
const columnOf = (cell: string): Column | undefined =>
    (Object.keys(headerWords) as Column[]).find((column) =>
        headerWords[column].includes(cell.trim().toLocaleLowerCase('eu')),
    );

/**
 * Reads a list pasted from a spreadsheet or CSV: tab, comma or semicolon separated,
 * with or without a header. Separate first-name and surname columns are joined;
 * without a header, a second column is the email, or any cell with "@".
 * Re-importing the same roster adds only new students; emails are compared without case.
 */
export function prepareRosterImport(csv: string, existing: RosterMember[]) {
    const parsed = Papa.parse<string[]>(csv.trim(), {
        skipEmptyLines: 'greedy',
    });
    if (parsed.errors.some((error) => error.code !== 'UndetectableDelimiter')) {
        throw new Error(
            'CSV datuak ez dira baliodunak. Egiaztatu komatxoak eta zutabeak.',
        );
    }
    const header = parsed.data[0]?.map(columnOf) ?? [];
    const hasHeader =
        header.includes('name') ||
        (header.includes('surname') && header.includes('email'));
    const rows = hasHeader ? parsed.data.slice(1) : parsed.data;
    const read = (row: string[]) => {
        const cells = row.map((cell) => cell?.trim() ?? '');
        if (hasHeader) {
            const pick = (column: Column) =>
                cells.filter(
                    (_, index) => header[index] === column && cells[index],
                );
            return {
                name: [...pick('name'), ...pick('surname')].join(' '),
                email: pick('email')[0] || null,
            };
        }
        if (cells.length > 2) {
            const at = cells.findIndex((cell) => cell.includes('@'));
            return {
                name: cells
                    .filter((cell, index) => index !== at && cell)
                    .join(' '),
                email: at < 0 ? null : cells[at],
            };
        }
        return { name: cells[0] ?? '', email: cells[1] || null };
    };
    const identity = (member: RosterMember) =>
        member.email
            ? `email:${member.email.trim().toLowerCase()}`
            : `name:${member.name.trim().toLocaleLowerCase('eu')}`;
    const seen = new Set(existing.map(identity));
    const members: RosterMember[] = [];
    let skipped = 0;
    for (const row of rows) {
        const { name, email } = read(row);
        if (!name) continue;
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
            throw new Error(`${name}: emaila ez da balioduna.`);
        const member = { name, email };
        const key = identity(member);
        if (seen.has(key)) {
            skipped++;
            continue;
        }
        seen.add(key);
        members.push(member);
    }
    if (!members.length && !skipped) throw new Error('Ez da izenik aurkitu.');
    return { members, skipped };
}

// Quote every cell and keep spreadsheet formulas from running in exported roster data.
export function rosterCsv(rows: (string | number | null)[][]) {
    return (
        '\uFEFF' +
        rows
            .map((row) =>
                row
                    .map((value) => {
                        let cell = String(value ?? '');
                        if (/^[=+@\-\t\r\n]/.test(cell)) cell = `'${cell}`;
                        return `"${cell.replace(/"/g, '""')}"`;
                    })
                    .join(','),
            )
            .join('\r\n')
    );
}
