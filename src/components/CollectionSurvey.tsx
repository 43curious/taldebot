import type { AgreementAnswer } from '../lib/reflectionQuestionnaire';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { SkillSlider } from './SkillSlider';
import { MultiSelect } from './MultiSelect';
import { reflectionCopy, surveyCopy } from '../lib/questionnaireCopy';
import type { Question, QuestionAnswers } from '../lib/questionnaires';
import type { Language } from '../lib/i18n';
import type { PreferenceKind } from '../lib/trackingTypes';
import type { TeacherSurveyTarget } from '../lib/teacherSurveyTarget';
import type { CodeSurveyTarget } from '../lib/surveyCollections';
import {
    commentLength,
    evaluationScore,
    isModuleEvaluation,
} from '../lib/moduleEvaluation';
function formRating(value: FormDataEntryValue | null): AgreementAnswer {
    if (value === 'cannot_assess' || value === 'did_not_participate')
        return value;
    const number = Number(value);
    return number === 1 ||
        number === 2 ||
        number === 3 ||
        number === 4 ||
        number === 5
        ? number
        : null;
}
interface Props {
    questions: Question[];
    peers: { id: number; name: string }[];
    studentId: number;
    token: string;
    codeTarget?: CodeSurveyTarget;
    lang: Language;
    trialVersionId?: number;
    teacherTarget?: TeacherSurveyTarget;
    teacherReturn?: string;
    initialEmail?: string;
    initialPreferences?: Record<PreferenceKind, number[]>;
    initialAssessment?: {
        values: Record<string, number | null>;
        submittedAt: string | null;
    };
}
export default function CollectionSurvey({
    questions,
    peers,
    studentId,
    token,
    codeTarget,
    lang,
    trialVersionId,
    teacherTarget,
    teacherReturn,
    initialEmail,
    initialPreferences,
    initialAssessment,
}: Props) {
    const formRef = useRef<HTMLFormElement>(null);
    const [ready, setReady] = useState(false);
    useEffect(() => setReady(true), []);
    const [preferences, setPreferences] = useState<
        Record<PreferenceKind, number[]>
    >(initialPreferences ?? { comfort: [], preferWith: [], preferAvoid: [] });
    const [saving, setSaving] = useState(false),
        [error, setError] = useState(''),
        [done, setDone] = useState(false);
    const tr = surveyCopy(lang);
    const reflection = reflectionCopy(lang);
    const [step, setStep] = useState(0);
    const headingRef = useRef<HTMLHeadingElement>(null);
    const hasRubric = questions.some((q) => q.type === 'self-rating');
    const moduleEvaluation = isModuleEvaluation(questions);
    const stepped = hasRubric || moduleEvaluation;
    const hasSkills = questions.some((q) => q.type === 'skill');
    const steps = moduleEvaluation
        ? hasSkills
            ? lang === 'en'
                ? ['My progress', 'Self and peer assessment']
                : ['Nire bilakaera', 'Auto- eta koebaluazioa']
            : [
                  lang === 'en'
                      ? 'Self and peer assessment'
                      : 'Auto- eta koebaluazioa',
              ]
        : lang === 'en'
          ? ['The team', 'Self-assessment', 'Peer assessment', 'Reflection']
          : ['Taldea', 'Autoebaluazioa', 'Koebaluazioa', 'Hausnarketa'];
    const questionStep = (question: Question) =>
        moduleEvaluation
            ? hasSkills && question.type !== 'skill'
                ? 1
                : 0
            : question.type === 'agreement'
              ? 0
              : question.type === 'self-rating'
                ? 1
                : question.type === 'peer-rating'
                  ? 2
                  : 3;
    const goToStep = (next: number) => {
        setStep(next);
        requestAnimationFrame(() => headingRef.current?.focus());
    };
    async function submit(event: SyntheticEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!formRef.current || saving) return;
        setSaving(true);
        setError('');
        const form = new FormData(formRef.current),
            answers: QuestionAnswers = {};
        for (const question of questions) {
            if (question.type === 'skill')
                answers[question.key] = form.get(question.key)
                    ? Number(form.get(question.key))
                    : null;
            else if (question.type === 'preference')
                answers[question.key] = preferences[question.key];
            else if (
                question.type === 'agreement' ||
                question.type === 'self-rating'
            ) {
                const value = form.get(question.key);
                answers[question.key] =
                    value === 'cannot_assess' || value === 'did_not_participate'
                        ? value
                        : value
                          ? Number(value)
                          : null;
            } else if (question.type === 'self-score') {
                const value = form.get(question.key);
                answers[question.key] = value ? Number(value) : null;
            } else if (question.type === 'peer-score') {
                answers[question.key] = Object.fromEntries(
                    peers
                        .filter((p) => p.id !== studentId)
                        .map((peer) => {
                            const value = form.get(
                                `${question.key}-${peer.id}`,
                            );
                            return [
                                String(peer.id),
                                value ? Number(value) : null,
                            ];
                        }),
                );
            } else if (question.type === 'peer-rating') {
                answers[question.key] = Object.fromEntries(
                    peers
                        .filter((p) => p.id !== studentId)
                        .map((peer) => {
                            const value = form.get(
                                `${question.key}-${peer.id}`,
                            );
                            return [String(peer.id), formRating(value)];
                        }),
                );
            } else if (question.type === 'peer-comment') {
                answers[question.key] = Object.fromEntries(
                    peers
                        .filter((p) => p.id !== studentId)
                        .map((peer) => [
                            String(peer.id),
                            String(
                                form.get(`${question.key}-${peer.id}`) ?? '',
                            ),
                        ]),
                );
            } else if (
                question.type === 'reflection-text' ||
                question.type === 'text' ||
                question.type === 'self-comment'
            )
                answers[question.key] = String(form.get(question.key) ?? '');
            else if (question.type === 'reflection-choice') {
                const value = form.get(question.key);
                answers[question.key] =
                    value === 'yes' || value === 'no' ? value : null;
            } else
                answers[question.key] = Object.fromEntries(
                    peers
                        .filter((p) => p.id !== studentId)
                        .flatMap((peer) => {
                            const answer = form.get(`collaboration-${peer.id}`);
                            return answer === 'yes' ||
                                answer === 'no' ||
                                answer === 'unsure' ||
                                answer === 'worked' ||
                                answer === 'never'
                                ? [[String(peer.id), answer]]
                                : [];
                        }),
                );
        }
        try {
            const response = await fetch(
                teacherTarget
                    ? '/api/admin/submit-survey'
                    : trialVersionId
                      ? '/api/admin/trial-questionnaire'
                      : '/api/student/submit-survey',
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(
                        teacherTarget
                            ? {
                                  target: teacherTarget,
                                  email:
                                      teacherTarget.kind === 'project'
                                          ? form.get('email')
                                          : undefined,
                                  answers,
                                  consent: form.get('consent') === 'on',
                              }
                            : trialVersionId
                              ? {
                                    versionId: trialVersionId,
                                    studentId,
                                    answers,
                                    consent: form.get('consent') === 'on',
                                }
                              : codeTarget
                                ? {
                                      ...codeTarget,
                                      answers,
                                      consent: form.get('consent') === 'on',
                                  }
                                : {
                                      token,
                                      answers,
                                      consent: form.get('consent') === 'on',
                                  },
                    ),
                },
            );
            if (!response.ok) throw new Error('Submission failed');
            setDone(true);
        } catch {
            setError(tr.error);
            setSaving(false);
        }
    }
    if (done)
        return (
            <section className="teacher-panel p-5 sm:p-6" role="status">
                <h2 className="text-xl">
                    {teacherTarget
                        ? lang === 'en'
                            ? 'Answers saved on the student’s behalf'
                            : 'Erantzunak ikaslearen partez gorde dira'
                        : trialVersionId
                          ? lang === 'en'
                              ? 'Trial completed'
                              : 'Proba osatu da'
                          : tr.done}
                </h2>
                <p className="mt-3 text-sm text-slate-600">
                    {teacherTarget
                        ? lang === 'en'
                            ? 'Your name was recorded with these answers.'
                            : 'Zure izena erantzunekin batera gorde da.'
                        : trialVersionId
                          ? lang === 'en'
                              ? 'Your answers are valid. Nothing was saved.'
                              : 'Erantzunak baliozkoak dira. Ez da ezer gorde.'
                          : tr.doneNote}
                </p>
                {teacherReturn && (
                    <a
                        href={`${teacherReturn}?saved=teacher-entry`}
                        className="teacher-button mt-5"
                    >
                        {lang === 'en'
                            ? 'Return to follow-up'
                            : 'Jarraipenera itzuli'}
                    </a>
                )}
            </section>
        );
    return (
        <form
            ref={formRef}
            onKeyDown={(event) => {
                if (
                    event.key === 'Enter' &&
                    event.target instanceof HTMLInputElement
                )
                    event.preventDefault();
            }}
            onSubmit={submit}
            className="collection-survey teacher-panel space-y-6 p-4 sm:p-6"
        >
            {teacherTarget?.kind === 'project' && (
                <label className="teacher-label">
                    {lang === 'en' ? 'Student email' : 'Ikaslearen emaila'}
                    <input
                        type="email"
                        name="email"
                        defaultValue={initialEmail}
                        required
                        autoComplete="off"
                    />
                </label>
            )}
            {(moduleEvaluation ||
                questions.some((q) => q.type === 'agreement')) && (
                <p className="text-sm leading-relaxed text-slate-600">
                    {moduleEvaluation
                        ? lang === 'en'
                            ? 'These named answers are visible to your responsible teachers and master administrators. Teammates cannot read them. They help the tutor assess contributions. The tutor decides the final grade.'
                            : 'Zure egungo irakasle arduradunek eta master administratzaileek ikusiko dituzte izen-abizenekin jasotako erantzunak. Taldekideek ezin dituzte irakurri. Ekarpenak baloratzeko lagungarriak dira. Tutoreak erabakitzen du azken nota.'
                        : reflection.privacy}
                </p>
            )}
            {stepped && (
                <div className="border-b border-slate-100 pb-4">
                    <nav
                        className="flex flex-wrap gap-2"
                        aria-label={
                            lang === 'en'
                                ? 'Assessment steps'
                                : 'Balorazioaren urratsak'
                        }
                    >
                        {steps.map((label, index) => (
                            <button
                                key={label}
                                type="button"
                                disabled={!ready}
                                onClick={() => goToStep(index)}
                                aria-current={
                                    step === index ? 'step' : undefined
                                }
                                className={`min-h-11 rounded-lg px-3 text-sm ${step === index ? 'bg-teal-50 font-semibold text-teal-800' : 'text-slate-500'}`}
                            >
                                {index + 1}. {label}
                            </button>
                        ))}
                    </nav>
                    <h2
                        ref={headingRef}
                        tabIndex={-1}
                        className="mt-5 text-xl font-semibold"
                    >
                        {steps[step]}
                    </h2>
                    <p className="mt-2 text-sm text-slate-500">
                        {moduleEvaluation && hasSkills && step === 0
                            ? lang === 'en'
                                ? 'These are the same professional and interpersonal skills you assessed before the teams were formed. Read each explanation and rate your current level from 1 to 10, using the same standard as at the start. Comparing both answers shows the progress you perceive over the module; it is not a skills test. Missing initial answers will remain unknown.'
                                : 'Taldeak osatu aurretik baloratu zenituen gaitasun profesional eta pertsonal berberak dira. Irakurri azalpenak eta baloratu zure egungo maila 1etik 10era, hasierako irizpide berarekin. Bi erantzunen arteko aldeak moduluan hauteman duzun bilakaera erakusten du; ez da gaitasun-proba bat. Hasierako erantzunik ez badago, konparazioa ezezaguna izango da.'
                            : lang === 'en'
                              ? 'Assess this project only. Leave an answer blank or choose “Cannot assess” when you lack evidence.'
                              : 'Baloratu proiektu hau bakarrik. Daturik ez baduzu, utzi hutsik edo aukeratu «Ezin dut baloratu».'}
                    </p>
                </div>
            )}
            {questions.map((question) => (
                <div
                    key={question.key}
                    hidden={stepped && questionStep(question) !== step}
                >
                    {question.type === 'skill' && moduleEvaluation ? (
                        <div className="border-b border-slate-100 pb-5">
                            <label
                                htmlFor={question.key}
                                className="text-sm font-semibold text-slate-800"
                            >
                                {question.label[lang]}
                            </label>
                            <p
                                id={`${question.key}-description`}
                                className="mt-2 text-sm leading-relaxed text-slate-500"
                            >
                                {question.explanation[lang]}
                            </p>
                            <div className="mt-3 flex flex-wrap items-center gap-4">
                                <p className="text-sm text-slate-500">
                                    {lang === 'en'
                                        ? 'At the start: '
                                        : 'Hasieran: '}
                                    {evaluationScore(
                                        initialAssessment?.values[question.key],
                                    ) === null
                                        ? lang === 'en'
                                            ? 'No initial answer'
                                            : 'Hasierako erantzunik ez'
                                        : `${initialAssessment!.values[question.key]} / 10`}
                                </p>
                                <label className="flex min-h-11 items-center gap-3 text-sm text-slate-700">
                                    {lang === 'en' ? 'Now' : 'Orain'}
                                    <select
                                        name={question.key}
                                        id={question.key}
                                        defaultValue=""
                                        aria-describedby={`${question.key}-description`}
                                        className="min-h-11 rounded-lg border border-slate-300 bg-white px-3"
                                    >
                                        <option value="">
                                            {lang === 'en'
                                                ? 'Cannot assess / unanswered'
                                                : 'Ezin dut baloratu / erantzunik gabe'}
                                        </option>
                                        {Array.from(
                                            { length: 10 },
                                            (_, index) => (
                                                <option
                                                    key={index}
                                                    value={index + 1}
                                                >
                                                    {index + 1} / 10
                                                </option>
                                            ),
                                        )}
                                    </select>
                                </label>
                            </div>
                        </div>
                    ) : question.type === 'self-score' ||
                      question.type === 'peer-score' ? (
                        <fieldset className="rounded-xl border border-slate-200 p-4">
                            <legend className="px-1 text-sm font-semibold text-slate-900">
                                {question.label[lang]}
                            </legend>
                            <p className="mb-3 text-sm leading-relaxed text-slate-500">
                                {question.explanation[lang]}
                            </p>
                            <div className="divide-y divide-slate-100">
                                {(question.type === 'self-score'
                                    ? [
                                          {
                                              id: studentId,
                                              name: lang === 'en' ? 'Me' : 'Ni',
                                          },
                                      ]
                                    : peers.filter((p) => p.id !== studentId)
                                ).map((peer) => (
                                    <label
                                        key={peer.id}
                                        className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm text-slate-700"
                                    >
                                        <span className="font-medium">
                                            {peer.name}
                                        </span>
                                        <select
                                            name={
                                                question.type === 'self-score'
                                                    ? question.key
                                                    : `${question.key}-${peer.id}`
                                            }
                                            defaultValue=""
                                            className="min-h-11 max-w-full rounded-lg border border-slate-300 bg-white px-3"
                                        >
                                            <option value="">
                                                {lang === 'en'
                                                    ? 'Cannot assess / unanswered'
                                                    : 'Ezin dut baloratu / erantzunik gabe'}
                                            </option>
                                            {Array.from(
                                                { length: 10 },
                                                (_, index) => (
                                                    <option
                                                        key={index}
                                                        value={index + 1}
                                                    >
                                                        {index + 1} / 10
                                                    </option>
                                                ),
                                            )}
                                        </select>
                                    </label>
                                ))}
                                {question.type === 'peer-score' &&
                                    !peers.some((p) => p.id !== studentId) && (
                                        <p className="py-3 text-sm text-slate-500">
                                            {lang === 'en'
                                                ? 'There are no other members in your recorded team.'
                                                : 'Gordetako taldean ez dago beste kiderik.'}
                                        </p>
                                    )}
                            </div>
                        </fieldset>
                    ) : question.type === 'skill' ? (
                        <div className="survey-skill-group">
                            <div className="survey-skill-item">
                                <SkillSlider
                                    label={question.label[lang]}
                                    name={question.key}
                                    description={question.explanation[lang]}
                                    unknownLabel={
                                        teacherTarget?.kind === 'project'
                                            ? undefined
                                            : teacherTarget
                                              ? lang === 'en'
                                                  ? 'Student’s assessment unavailable'
                                                  : 'Ez dago ikaslearen baloraziorik'
                                              : tr.unknown
                                    }
                                />
                            </div>
                        </div>
                    ) : question.type === 'preference' ? (
                        <MultiSelect
                            lang={lang}
                            name={question.key}
                            label={question.label[lang]}
                            placeholder={question.explanation[lang]}
                            options={peers}
                            value={preferences[question.key]}
                            maxSelections={question.key === 'comfort' ? 1 : 3}
                            onChange={(ids) =>
                                setPreferences((previous) => ({
                                    ...previous,
                                    [question.key]: ids,
                                }))
                            }
                            excludedIds={[
                                studentId,
                                ...Object.entries(preferences)
                                    .filter(([key]) => key !== question.key)
                                    .flatMap(([, ids]) => ids),
                            ]}
                            variant={
                                question.key === 'preferAvoid'
                                    ? 'red'
                                    : question.key === 'comfort'
                                      ? 'green'
                                      : 'teal'
                            }
                        />
                    ) : question.type === 'agreement' ||
                      question.type === 'self-rating' ? (
                        <fieldset className="rounded-xl border border-slate-200 p-4">
                            <legend className="px-1 text-sm font-semibold text-slate-900">
                                {question.label[lang]}
                            </legend>
                            <p className="mb-3 text-xs text-slate-500">
                                {question.explanation[lang]}
                            </p>
                            <div
                                className={
                                    question.type === 'self-rating'
                                        ? 'grid grid-cols-5 gap-2'
                                        : 'grid gap-2 sm:grid-cols-5'
                                }
                            >
                                {question.options.anchors.map(
                                    (anchor, index) => (
                                        <label
                                            key={index}
                                            className={
                                                question.type === 'self-rating'
                                                    ? 'flex min-h-11 flex-col items-center gap-1 rounded-lg border border-slate-200 px-1 py-3 text-center text-sm text-slate-700 has-[:checked]:border-teal-600 has-[:checked]:bg-teal-50'
                                                    : 'flex min-h-11 items-center gap-2 text-sm text-slate-700'
                                            }
                                        >
                                            <input
                                                type="radio"
                                                name={question.key}
                                                value={index + 1}
                                            />
                                            {question.type === 'self-rating' ? (
                                                <>
                                                    <span className="font-medium">
                                                        {index + 1}
                                                    </span>
                                                    <span className="text-xs">
                                                        {anchor[lang]}
                                                    </span>
                                                </>
                                            ) : (
                                                <span>
                                                    {index + 1} · {anchor[lang]}
                                                </span>
                                            )}
                                        </label>
                                    ),
                                )}
                            </div>
                            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t border-slate-100 pt-2">
                                {[
                                    [
                                        'cannot_assess',
                                        question.options.cannot_assess[lang],
                                    ],
                                    [
                                        'did_not_participate',
                                        question.options.did_not_participate[
                                            lang
                                        ],
                                    ],
                                    ['', question.options.unknown[lang]],
                                ].map(([value, label]) => (
                                    <label
                                        key={value}
                                        className="flex min-h-11 items-center gap-2 text-sm text-slate-600"
                                    >
                                        <input
                                            type="radio"
                                            name={question.key}
                                            value={value}
                                        />
                                        <span>{label}</span>
                                    </label>
                                ))}
                            </div>
                        </fieldset>
                    ) : question.type === 'peer-rating' ? (
                        <fieldset className="rounded-xl border border-slate-200 p-4">
                            <legend className="px-1 text-sm font-semibold text-slate-900">
                                {question.label[lang]}
                            </legend>
                            <p className="mb-3 text-xs text-slate-500">
                                {question.explanation[lang]}
                            </p>
                            <div className="divide-y divide-slate-100">
                                {peers
                                    .filter((peer) => peer.id !== studentId)
                                    .map((peer) => (
                                        <label
                                            key={peer.id}
                                            className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm text-slate-700"
                                        >
                                            <span>{peer.name}</span>
                                            <select
                                                name={`${question.key}-${peer.id}`}
                                                className="max-w-full"
                                            >
                                                <option value="">
                                                    {
                                                        question.options
                                                            .unknown[lang]
                                                    }
                                                </option>
                                                {question.options.anchors.map(
                                                    (anchor, index) => (
                                                        <option
                                                            key={index}
                                                            value={index + 1}
                                                        >
                                                            {index + 1} ·{' '}
                                                            {anchor[lang]}
                                                        </option>
                                                    ),
                                                )}
                                                <option value="cannot_assess">
                                                    {
                                                        question.options
                                                            .cannot_assess[lang]
                                                    }
                                                </option>
                                                <option value="did_not_participate">
                                                    {
                                                        question.options
                                                            .did_not_participate[
                                                            lang
                                                        ]
                                                    }
                                                </option>
                                            </select>
                                        </label>
                                    ))}
                                {!peers.some(
                                    (peer) => peer.id !== studentId,
                                ) && (
                                    <p className="py-3 text-sm text-slate-500">
                                        {lang === 'en'
                                            ? 'There are no other members in this team.'
                                            : 'Ez dago beste kiderik talde honetan.'}
                                    </p>
                                )}
                            </div>
                        </fieldset>
                    ) : question.type === 'peer-comment' ? (
                        <fieldset className="rounded-xl border border-slate-200 p-4">
                            <legend className="px-1 text-sm font-semibold text-slate-900">
                                {question.label[lang]}
                            </legend>
                            <p className="mb-3 text-sm leading-relaxed text-slate-500">
                                {question.explanation[lang]}
                            </p>
                            <div className="space-y-4">
                                {peers
                                    .filter((p) => p.id !== studentId)
                                    .map((peer) => (
                                        <label
                                            key={peer.id}
                                            className="teacher-label"
                                        >
                                            {peer.name}
                                            <textarea
                                                name={`${question.key}-${peer.id}`}
                                                maxLength={commentLength}
                                                rows={3}
                                            />
                                        </label>
                                    ))}
                                {!peers.some((p) => p.id !== studentId) && (
                                    <p className="text-sm text-slate-500">
                                        {lang === 'en'
                                            ? 'There are no other members in your recorded team.'
                                            : 'Gordetako taldean ez dago beste kiderik.'}
                                    </p>
                                )}
                            </div>
                        </fieldset>
                    ) : question.type === 'self-comment' ? (
                        <label className="teacher-label">
                            {question.label[lang]}
                            <textarea
                                name={question.key}
                                maxLength={commentLength}
                                rows={3}
                                aria-describedby={`${question.key}-help`}
                            />
                            <span
                                id={`${question.key}-help`}
                                className="text-xs font-normal text-slate-500"
                            >
                                {question.explanation[lang]}
                            </span>
                        </label>
                    ) : question.type === 'reflection-text' ||
                      question.type === 'text' ? (
                        <label className="teacher-label">
                            {question.label[lang]}
                            <textarea
                                name={question.key}
                                maxLength={1500}
                                rows={3}
                                aria-describedby={`${question.key}-help`}
                            />
                            <span
                                id={`${question.key}-help`}
                                className="text-xs font-normal text-slate-500"
                            >
                                {question.explanation[lang]}
                            </span>
                        </label>
                    ) : question.type === 'reflection-choice' ? (
                        <label className="teacher-label">
                            {question.label[lang]}
                            <select
                                name={question.key}
                                aria-describedby={`${question.key}-help`}
                            >
                                <option value="">
                                    {question.options.unknown[lang]}
                                </option>
                                <option value="yes">
                                    {question.options.yes[lang]}
                                </option>
                                <option value="no">
                                    {question.options.no[lang]}
                                </option>
                            </select>
                            <span
                                id={`${question.key}-help`}
                                className="text-xs font-normal text-slate-500"
                            >
                                {question.explanation[lang]}
                            </span>
                        </label>
                    ) : (
                        <fieldset className="rounded-xl border border-slate-200 p-4">
                            <legend className="px-1 text-sm font-bold text-slate-900">
                                {question.label[lang]}
                            </legend>
                            <p className="mb-4 whitespace-pre-line text-sm leading-relaxed text-slate-600">
                                {question.explanation[lang]}
                            </p>
                            <div className="divide-y divide-slate-100">
                                {peers
                                    .filter((peer) => peer.id !== studentId)
                                    .map((peer) => (
                                        <label
                                            key={peer.id}
                                            className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm text-slate-700"
                                        >
                                            <span>{peer.name}</span>
                                            <select
                                                name={`collaboration-${peer.id}`}
                                                className="max-w-full"
                                            >
                                                <option value="">
                                                    {question.type ===
                                                    'activity-collaboration'
                                                        ? question.options
                                                              .unknown[lang]
                                                        : tr.unasked}
                                                </option>
                                                {question.type ===
                                                'activity-collaboration' ? (
                                                    <>
                                                        <option value="yes">
                                                            {
                                                                question.options
                                                                    .yes[lang]
                                                            }
                                                        </option>
                                                        <option value="no">
                                                            {
                                                                question.options
                                                                    .no[lang]
                                                            }
                                                        </option>
                                                        <option value="unsure">
                                                            {
                                                                question.options
                                                                    .unsure[
                                                                    lang
                                                                ]
                                                            }
                                                        </option>
                                                    </>
                                                ) : (
                                                    <>
                                                        <option value="worked">
                                                            {tr.worked}
                                                        </option>
                                                        <option value="never">
                                                            {tr.never}
                                                        </option>
                                                    </>
                                                )}
                                            </select>
                                        </label>
                                    ))}
                            </div>
                        </fieldset>
                    )}
                </div>
            ))}
            {hasSkills && !moduleEvaluation && (
                <p className="text-xs text-slate-500">{tr.scale}</p>
            )}
            <div
                hidden={stepped && step !== steps.length - 1}
                className="space-y-5"
            >
                <p className="text-xs leading-relaxed text-slate-500">
                    {teacherTarget
                        ? lang === 'en'
                            ? 'The student’s currently responsible teachers and master administrators can see these answers.'
                            : 'Ikaslearen egungo irakasle arduradunek eta master administratzaileek ikus ditzakete erantzun hauek.'
                        : tr.privacy}
                </p>
                <label className="flex min-h-11 items-start gap-3 text-sm leading-relaxed text-slate-600">
                    <input
                        name="consent"
                        type="checkbox"
                        required
                        className="mt-1 shrink-0"
                    />
                    <span>
                        {teacherTarget
                            ? lang === 'en'
                                ? 'I confirm I am entering these answers on the student’s behalf.'
                                : 'Erantzun hauek ikaslearen partez sartzen ari naizela baieztatzen dut.'
                            : moduleEvaluation
                              ? lang === 'en'
                                  ? 'I agree to use these answers to inform the tutor’s assessment.'
                                  : 'Erantzunak tutorearen ebaluazioa orientatzeko erabiltzea onartzen dut.'
                              : tr.consent}
                    </span>
                </label>
                {error && (
                    <p role="alert" className="text-sm text-red-700">
                        {error}
                    </p>
                )}
                <button
                    type="submit"
                    disabled={!ready || saving}
                    className="teacher-button teacher-button-primary"
                >
                    {saving ? tr.sending : tr.send}
                </button>
            </div>
            {stepped && (
                <div className="flex flex-wrap justify-between gap-3 border-t border-slate-100 pt-4">
                    {step > 0 ? (
                        <button
                            type="button"
                            disabled={!ready}
                            className="teacher-button"
                            onClick={() => goToStep(step - 1)}
                        >
                            {lang === 'en' ? '← Previous' : '← Aurrekoa'}
                        </button>
                    ) : (
                        <span />
                    )}
                    {step < steps.length - 1 && (
                        <button
                            type="button"
                            disabled={!ready}
                            className="teacher-button teacher-button-primary"
                            onClick={() => goToStep(step + 1)}
                        >
                            {lang === 'en' ? 'Next →' : 'Hurrengoa →'}
                        </button>
                    )}
                </div>
            )}
        </form>
    );
}
