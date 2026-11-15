import { useEffect, useState } from 'react';

interface Props {
    surveyId: number;
    pending: { studentId: number; studentName: string }[];
}
export default function SurveyInvitations({ surveyId, pending }: Props) {
    const [ready, setReady] = useState(false);
    useEffect(() => setReady(true), []);
    const [links, setLinks] = useState<Record<number, string>>({});
    const [busy, setBusy] = useState<number | null>(null);
    const [feedback, setFeedback] = useState('');
    const [error, setError] = useState('');
    async function prepare(studentId: number) {
        setBusy(studentId);
        setError('');
        setFeedback('');
        try {
            const response = await fetch('/api/admin/survey-invitations', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ surveyId, studentId }),
            });
            if (!response.ok) throw new Error();
            const result: { links: { studentId: number; url: string }[] } =
                await response.json();
            const link = result.links.find(
                (item) => item.studentId === studentId,
            );
            if (!link) throw new Error();
            setLinks((previous) => ({ ...previous, [studentId]: link.url }));
            setFeedback('Esteka prest dago. Ikasle honi bakarrik eman.');
        } catch {
            setError(
                'Ezin izan da esteka prestatu. Egiaztatu inkesta irekita dagoela eta ikasleak oraindik ez duela erantzun.',
            );
        } finally {
            setBusy(null);
        }
    }
    async function copy(url: string) {
        try {
            await navigator.clipboard.writeText(url);
            setFeedback('Esteka kopiatu da.');
        } catch {
            setFeedback('Hautatu estekaren testua eta kopiatu eskuz.');
        }
    }
    return (
        <div className="mt-3">
            <p className="mb-4 text-sm text-slate-500">
                Esteka pertsonalak dira. Berri bat prestatzeak ikasle horren
                aurreko esteka ordezkatzen du. 30 egunez balioko du, inkesta
                irekita dagoen bitartean.
            </p>
            <div className="divide-y divide-slate-100">
                {pending.map((person) => (
                    <div key={person.studentId} className="py-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <span className="text-sm text-slate-800">
                                {person.studentName}
                            </span>
                            <button
                                type="button"
                                className="teacher-button"
                                disabled={!ready || busy !== null}
                                onClick={() => prepare(person.studentId)}
                            >
                                {busy === person.studentId
                                    ? 'Prestatzen…'
                                    : links[person.studentId]
                                      ? 'Esteka berritu'
                                      : 'Esteka prestatu'}
                            </button>
                        </div>
                        {links[person.studentId] && (
                            <div className="mt-3 flex flex-wrap gap-2">
                                <label className="teacher-label min-w-0 flex-1">
                                    <span className="sr-only">
                                        {person.studentName} · Esteka pertsonala
                                    </span>
                                    <input
                                        className="w-full"
                                        readOnly
                                        value={links[person.studentId]}
                                        onFocus={(event) =>
                                            event.target.select()
                                        }
                                    />
                                </label>
                                <button
                                    type="button"
                                    className="teacher-button"
                                    aria-label={`${person.studentName} · Esteka kopiatu`}
                                    onClick={() =>
                                        copy(links[person.studentId])
                                    }
                                >
                                    Kopiatu
                                </button>
                            </div>
                        )}
                    </div>
                ))}
            </div>
            <p role="status" className="mt-3 text-sm text-teal-700">
                {feedback}
            </p>
            {error && (
                <p role="alert" className="mt-3 text-sm text-red-700">
                    {error}
                </p>
            )}
        </div>
    );
}
