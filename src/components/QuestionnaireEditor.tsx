import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { ArrowUp, ArrowDown, Plus, X } from 'lucide-react';
import { standardQuestions } from '../lib/questionnaireDefaults';
import type { Question } from '../lib/questionnaires';
import type { SurveyPhase } from '../lib/projectQuestionnaires';

interface Props {
    id?: number;
    initialName: string;
    initialQuestions: Question[];
    availableQuestions?: Question[];
    projectId?: number;
    phase?: SurveyPhase;
    locked?: boolean;
    saveLabel?: string;
}
const description = (q: Question) =>
    q.type === 'skill'
        ? 'Autoebaluazioa · 1–10'
        : q.type === 'self-score'
          ? 'Auto- eta koebaluazioa · 1–10'
          : q.type === 'peer-score'
            ? 'Kide bakoitzaren ekarpena · 1–10'
            : q.type === 'self-comment'
              ? 'Norberaren eta kideen iruzkinak · aukerakoa'
              : q.type === 'peer-comment'
                ? 'Kide bakoitzari buruzko iruzkina · aukerakoa'
                : q.type === 'self-rating'
                  ? 'Auto- eta koebaluazioa · 1–5'
                  : q.type === 'agreement'
                    ? 'Taldearen balorazioa · 1–5'
                    : q.type === 'preference'
                      ? 'Taldekideak aukeratu'
                      : q.type === 'text' || q.type === 'reflection-text'
                        ? 'Erantzun irekia · aukerakoa'
                        : q.type === 'reflection-choice'
                          ? 'Bai / ez / erantzunik gabe'
                          : 'Kide bakoitzari buruzko galdera';
const isPeerQuestion = (q: Question) =>
    q.type === 'peer-rating' ||
    q.type === 'peer-score' ||
    q.type === 'peer-comment';
const isPair = (self: Question, peer: Question) =>
    (self.type === 'self-score' && peer.type === 'peer-score') ||
    (self.type === 'self-comment' && peer.type === 'peer-comment') ||
    (self.type === 'self-rating' &&
        peer.type === 'peer-rating' &&
        self.criterion === peer.criterion);

export default function QuestionnaireEditor({
    id,
    initialName,
    initialQuestions,
    availableQuestions = standardQuestions(),
    projectId,
    phase = 'preparation',
    locked = false,
    saveLabel,
}: Props) {
    const [ready, setReady] = useState(false);
    useEffect(() => setReady(true), []);
    const [name, setName] = useState(initialName);
    const [questions, setQuestions] = useState(initialQuestions);
    const [selected, setSelected] = useState(initialQuestions[0]?.key ?? '');
    const editorRef = useRef<HTMLDivElement>(null);
    function selectQuestion(key: string) {
        setSelected(key);
        if (window.matchMedia('(max-width: 1023px)').matches)
            requestAnimationFrame(() => {
                editorRef.current?.scrollIntoView({ block: 'start' });
                editorRef.current
                    ?.querySelector('textarea')
                    ?.focus({ preventScroll: true });
            });
    }
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const items = questions.filter((q) => !isPeerQuestion(q));
    const current = questions.find((q) => q.key === selected);
    const peer = current
        ? questions.find((q) => isPair(current, q))
        : undefined;
    const library = availableQuestions.filter(
        (q) =>
            !isPeerQuestion(q) && !questions.some((item) => item.key === q.key),
    );
    const weights = questions
        .filter((q) => q.type === 'self-rating')
        .reduce((sum, q) => sum + q.weight, 0);
    const edit = (
        key: string,
        field: 'label' | 'explanation',
        lang: 'eu' | 'en',
        value: string,
    ) =>
        setQuestions((rows) =>
            rows.map((q) =>
                q.key === key
                    ? { ...q, [field]: { ...q[field], [lang]: value } }
                    : q,
            ),
        );
    function add(question: Question) {
        const paired = availableQuestions.filter((q) => isPair(question, q));
        setQuestions((rows) => [...rows, question, ...paired]);
        selectQuestion(question.key);
    }
    function remove(question: Question) {
        const remaining = questions.filter(
            (q) => q.key !== question.key && !isPair(question, q),
        );
        setQuestions(remaining);
        if (selected === question.key) setSelected(remaining[0]?.key ?? '');
    }
    function move(key: string, delta: number) {
        const order = items.map((q) => q.key);
        const index = order.indexOf(key);
        [order[index], order[index + delta]] = [
            order[index + delta],
            order[index],
        ];
        setQuestions(
            order.flatMap((itemKey) => {
                const question = questions.find((q) => q.key === itemKey)!;
                return [
                    question,
                    ...questions.filter((q) => isPair(question, q)),
                ];
            }),
        );
    }
    async function save(event: SyntheticEvent<HTMLFormElement>) {
        event.preventDefault();
        setSaving(true);
        setError('');
        try {
            const response = await fetch(
                projectId
                    ? '/api/admin/project-questionnaires'
                    : '/api/admin/questionnaires',
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(
                        projectId
                            ? { projectId, phase, questions }
                            : { id, name, questions },
                    ),
                },
            );
            const result = await response.json();
            if (!response.ok)
                throw new Error(
                    result.error || 'Ezin izan dira galderak gorde.',
                );
            window.location.assign(
                projectId
                    ? `/admin/monitor/${projectId}/questions?phase=${phase}&saved=1`
                    : `/admin/questionnaires?id=${result.questionnaireId}&saved=1`,
            );
        } catch (caught) {
            setError(
                caught instanceof Error
                    ? caught.message
                    : 'Ezin izan da gorde.',
            );
            setSaving(false);
        }
    }
    function wording(question: Question, label: string, lang: 'eu' | 'en') {
        return (
            <label className="teacher-label" key={`${question.key}-${lang}`}>
                {label}
                <textarea
                    required
                    rows={2}
                    maxLength={500}
                    value={question.label[lang]}
                    disabled={!ready || locked}
                    onChange={(event) =>
                        edit(question.key, 'label', lang, event.target.value)
                    }
                />
            </label>
        );
    }
    return (
        <form onSubmit={save} className="questionnaire-editor space-y-5">
            {!projectId && (
                <label className="teacher-label">
                    Galdera-sortaren izena
                    <input
                        required
                        maxLength={120}
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                    />
                </label>
            )}
            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,.8fr)]">
                <div className="min-w-0 space-y-4">
                    <div className="flex items-center justify-between gap-3">
                        <h2 className="text-base">
                            Galderak{' '}
                            <span className="text-sm font-normal text-slate-400">
                                {items.length}
                            </span>
                        </h2>
                        <p className="text-xs text-slate-500">
                            Aukeratu bat editatzeko
                        </p>
                    </div>
                    <div className="teacher-panel divide-y divide-slate-100">
                        {items.map((question, index) => (
                            <div
                                key={question.key}
                                className={
                                    selected === question.key
                                        ? 'bg-teal-50/50 first:rounded-t-xl last:rounded-b-xl'
                                        : ''
                                }
                            >
                                <div className="flex min-w-0 items-center gap-2 p-3">
                                    <button
                                        type="button"
                                        className="flex min-h-11 min-w-0 flex-1 items-start gap-3 text-left"
                                        onClick={() =>
                                            selectQuestion(question.key)
                                        }
                                        aria-pressed={selected === question.key}
                                    >
                                        <span className="pt-1 text-xs text-slate-400">
                                            {index + 1}.
                                        </span>
                                        <span className="min-w-0">
                                            <span className="block break-words text-sm font-medium text-slate-800">
                                                {question.type === 'self-rating'
                                                    ? question.criterionLabel.eu
                                                    : question.label.eu}
                                            </span>
                                            <span className="mt-1 block text-xs text-slate-500">
                                                {description(question)}
                                                {'weight' in question
                                                    ? ` · %${question.weight}`
                                                    : ''}
                                            </span>
                                        </span>
                                    </button>
                                    {!locked && (
                                        <details className="teacher-menu shrink-0">
                                            <summary
                                                aria-label={`${question.label.eu}: galderaren aukerak`}
                                            >
                                                ···
                                            </summary>
                                            <div className="teacher-menu-content">
                                                <button
                                                    type="button"
                                                    disabled={index === 0}
                                                    onClick={() =>
                                                        move(question.key, -1)
                                                    }
                                                >
                                                    <ArrowUp
                                                        size={16}
                                                        className="mr-2"
                                                    />
                                                    Gora mugitu
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={
                                                        index ===
                                                        items.length - 1
                                                    }
                                                    onClick={() =>
                                                        move(question.key, 1)
                                                    }
                                                >
                                                    <ArrowDown
                                                        size={16}
                                                        className="mr-2"
                                                    />
                                                    Behera mugitu
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        remove(question)
                                                    }
                                                >
                                                    <X
                                                        size={16}
                                                        className="mr-2"
                                                    />
                                                    Galdera kendu
                                                </button>
                                            </div>
                                        </details>
                                    )}
                                </div>
                            </div>
                        ))}
                        {!items.length && (
                            <p className="p-5 text-sm text-slate-500">
                                Gehitu lehen galdera beheko aukeretatik.
                            </p>
                        )}
                    </div>
                    {!locked && (
                        <details className="teacher-panel p-4">
                            <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-teal-700">
                                <Plus size={16} />
                                Galdera gehitu
                            </summary>
                            <button
                                type="button"
                                className="teacher-button my-3 w-full"
                                onClick={() =>
                                    add({
                                        type: 'text',
                                        key: `custom_${crypto.randomUUID()}`,
                                        label: {
                                            eu: 'Galdera berria',
                                            en: 'New question',
                                        },
                                        explanation: { eu: '', en: '' },
                                    })
                                }
                            >
                                + Erantzun irekiko galdera berria
                            </button>
                            <div className="divide-y divide-slate-100">
                                {library.map((q) => (
                                    <button
                                        className="flex min-h-11 w-full items-center justify-between gap-3 py-3 text-left text-sm text-slate-700"
                                        type="button"
                                        key={q.key}
                                        onClick={() => add(q)}
                                    >
                                        <span>
                                            {q.type === 'self-rating'
                                                ? q.criterionLabel.eu
                                                : q.label.eu}
                                        </span>
                                        <Plus size={16} className="shrink-0" />
                                    </button>
                                ))}
                            </div>
                        </details>
                    )}
                    {questions.some((q) => q.type === 'self-rating') && (
                        <p
                            role="status"
                            className={`text-sm ${weights === 100 ? 'text-slate-500' : 'text-red-700'}`}
                        >
                            Errubrikaren pisuak: %{weights}
                            {weights !== 100 ? ' · %100 behar da' : ''}
                        </p>
                    )}
                </div>
                <div
                    ref={editorRef}
                    className="min-w-0 scroll-mt-5 space-y-4 lg:sticky lg:top-5"
                >
                    {current && (
                        <section
                            className="teacher-panel space-y-4 p-4 sm:p-5"
                            aria-label="Galdera editatu"
                        >
                            <h2 className="text-base">
                                {locked ? 'Galdera' : 'Galdera editatu'}
                            </h2>
                            {wording(
                                current,
                                current.type === 'self-rating' ||
                                    current.type === 'self-score' ||
                                    current.type === 'self-comment'
                                    ? 'Norberari galdetuko zaiona'
                                    : 'Ikasleari galdetuko zaiona',
                                'eu',
                            )}
                            {peer &&
                                wording(
                                    peer,
                                    'Taldekide bakoitzari buruz galdetuko zaiona',
                                    'eu',
                                )}
                            {current.type === 'self-rating' && (
                                <label className="teacher-label">
                                    Irizpide honen pisua (%)
                                    <input
                                        type="number"
                                        min="1"
                                        max="100"
                                        required
                                        value={current.weight}
                                        disabled={!ready || locked}
                                        onChange={(event) => {
                                            const weight = Number(
                                                event.target.value,
                                            );
                                            setQuestions((rows) =>
                                                rows.map((q) =>
                                                    (q.type === 'self-rating' ||
                                                        q.type ===
                                                            'peer-rating') &&
                                                    q.criterion ===
                                                        current.criterion
                                                        ? {
                                                              ...q,
                                                              weight,
                                                              explanation: {
                                                                  eu: q.explanation.eu.replace(
                                                                      / · Pisua: %\d+\./,
                                                                      ` · Pisua: %${weight}.`,
                                                                  ),
                                                                  en: q.explanation.en.replace(
                                                                      / · Weight: \d+%\./,
                                                                      ` · Weight: ${weight}%.`,
                                                                  ),
                                                              },
                                                          }
                                                        : q,
                                                ),
                                            );
                                        }}
                                    />
                                </label>
                            )}
                            <label className="teacher-label">
                                Laguntza-testua (aukerakoa)
                                <textarea
                                    rows={2}
                                    maxLength={3000}
                                    disabled={!ready || locked}
                                    value={current.explanation.eu}
                                    onChange={(event) =>
                                        edit(
                                            current.key,
                                            'explanation',
                                            'eu',
                                            event.target.value,
                                        )
                                    }
                                />
                            </label>
                            <details>
                                <summary className="flex min-h-11 cursor-pointer items-center text-sm text-slate-500">
                                    English · itzulpena editatu
                                </summary>
                                <div className="mt-3 space-y-4">
                                    {wording(
                                        current,
                                        'Question · English',
                                        'en',
                                    )}
                                    {peer &&
                                        wording(
                                            peer,
                                            'Peer question · English',
                                            'en',
                                        )}
                                    <label className="teacher-label">
                                        Help text · English
                                        <textarea
                                            rows={2}
                                            maxLength={3000}
                                            disabled={!ready || locked}
                                            value={current.explanation.en}
                                            onChange={(event) =>
                                                edit(
                                                    current.key,
                                                    'explanation',
                                                    'en',
                                                    event.target.value,
                                                )
                                            }
                                        />
                                    </label>
                                </div>
                            </details>
                            <div
                                className="border-t border-slate-100 pt-4"
                                aria-label="Ikaslearen aurrebista"
                            >
                                <p className="mb-3 text-xs font-medium text-slate-500">
                                    IKASLEAREN AURREBISTA
                                </p>
                                <p className="text-sm font-medium text-slate-800">
                                    {current.label.eu}
                                </p>
                                <p className="mt-2 text-xs text-slate-500">
                                    {current.explanation.eu}
                                </p>
                                <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-500">
                                    {current.type === 'text' ||
                                    current.type === 'reflection-text' ||
                                    current.type === 'self-comment'
                                        ? 'Ikasleak hemen idatziko du erantzuna…'
                                        : description(current)}
                                    {current.type === 'self-rating' ||
                                    current.type === 'agreement'
                                        ? ' · 1 · 2 · 3 · 4 · 5'
                                        : ''}
                                </div>
                            </div>
                        </section>
                    )}
                </div>
            </div>
            {error && (
                <p role="alert" className="text-sm text-red-700">
                    {error}
                </p>
            )}
            {!locked && (
                <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 pt-5">
                    <button
                        type="submit"
                        className="teacher-button teacher-button-primary"
                        disabled={
                            !ready ||
                            saving ||
                            !questions.length ||
                            (questions.some((q) => q.type === 'self-rating') &&
                                weights !== 100)
                        }
                    >
                        {saving
                            ? 'Gordetzen…'
                            : (saveLabel ?? 'Galderak gorde')}
                    </button>
                    <span className="text-xs text-slate-500">
                        Prest duzunean, gorde galdera-sorta.
                    </span>
                </div>
            )}
        </form>
    );
}
