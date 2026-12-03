import { useState } from 'react';
import { skillScale } from '../lib/skills';
import './StudentAssessmentChartView.css';

interface DatedLabel {
    value: string;
    label: string;
}

interface Project {
    id: number;
    name: string;
    date?: DatedLabel;
    scores: Partial<Record<string, number | null>>;
}

interface SkillGroup {
    label: string;
    skills: { key: string; label: string }[];
}

interface Props {
    projects: Project[];
    groups: SkillGroup[];
}

interface Bar {
    key: string | number;
    label: string;
    date?: DatedLabel;
    score: number | null;
}

export default function StudentAssessmentChartView({
    projects,
    groups,
}: Props) {
    const skills = groups.flatMap(({ skills }) => skills);
    const [view, setView] = useState<'history' | 'project'>('history');
    const [skillKey, setSkillKey] = useState(
        () =>
            skills.find(({ key }) =>
                projects.some(({ scores }) => scores[key] != null),
            )?.key ?? skills[0].key,
    );
    const [projectId, setProjectId] = useState(
        () => projects[projects.length - 1].id,
    );
    const skill = skills.find(({ key }) => key === skillKey) ?? skills[0];
    const project =
        projects.find(({ id }) => id === projectId) ??
        projects[projects.length - 1];
    const inProject = view === 'project';
    const bars: Bar[] = inProject
        ? skills.map(({ key, label }) => ({
              key,
              label,
              score: project.scores[key] ?? null,
          }))
        : projects.map(({ id, name, date, scores }) => ({
              key: id,
              label: name,
              date,
              score: scores[skill.key] ?? null,
          }));

    return (
        <div className="mt-3 space-y-3">
            <div
                className="teacher-toolbar"
                role="group"
                aria-label="Autoebaluazioaren ikuspegia"
            >
                <button
                    type="button"
                    className="teacher-button aria-pressed:border-teal-700 aria-pressed:bg-teal-50 aria-pressed:text-teal-800"
                    aria-pressed={!inProject}
                    onClick={() => setView('history')}
                >
                    Bilakaera
                </button>
                <button
                    type="button"
                    className="teacher-button aria-pressed:border-teal-700 aria-pressed:bg-teal-50 aria-pressed:text-teal-800"
                    aria-pressed={inProject}
                    onClick={() => setView('project')}
                >
                    Proiektuka
                </button>
            </div>
            {inProject ? (
                <label className="teacher-label max-w-md">
                    Proiektua
                    <select
                        value={projectId}
                        onChange={(event) =>
                            setProjectId(Number(event.currentTarget.value))
                        }
                    >
                        {projects.map(({ id, name, date }) => (
                            <option key={id} value={id}>
                                {date ? `${name} · ${date.label}` : name}
                            </option>
                        ))}
                    </select>
                </label>
            ) : (
                <label className="teacher-label max-w-md">
                    Gaitasuna
                    <select
                        value={skillKey}
                        onChange={(event) =>
                            setSkillKey(event.currentTarget.value)
                        }
                    >
                        {groups.map((group) => (
                            <optgroup key={group.label} label={group.label}>
                                {group.skills.map(({ key, label }) => (
                                    <option key={key} value={key}>
                                        {label}
                                    </option>
                                ))}
                            </optgroup>
                        ))}
                    </select>
                </label>
            )}
            <figure
                className={`assessment-chart rounded-lg border border-slate-200 px-3 py-3${inProject ? ' assessment-chart-project' : ''}`}
            >
                <figcaption
                    id="assessment-chart-title"
                    className="break-words text-sm font-medium text-slate-800"
                    aria-live="polite"
                >
                    {inProject ? project.name : skill.label}
                    {inProject && project.date && (
                        <time
                            dateTime={project.date.value}
                            className="ml-2 text-xs font-normal text-slate-500"
                        >
                            {project.date.label}
                        </time>
                    )}
                </figcaption>
                <p className="mb-1 mt-1 text-xs text-slate-500">
                    {inProject
                        ? '1–10 · Mugitu alboetara gaitasun guztiak ikusteko'
                        : '1–10 · Proiektu zaharrenetik berrienera'}
                </p>
                <div className="chart-body">
                    <div
                        className="chart-axis text-xs text-slate-500"
                        aria-hidden="true"
                    >
                        <span>10</span>
                        <span>5</span>
                        <span>0</span>
                    </div>
                    <div
                        key={inProject ? project.id : skill.key}
                        className="chart-scroll"
                        role="region"
                        aria-labelledby="assessment-chart-title"
                        tabIndex={bars.length > 2 ? 0 : undefined}
                    >
                        <ol className="chart-bars" role="list">
                            {bars.map(({ key, label, date, score }) => (
                                <li key={key} className="flex min-w-0 flex-col">
                                    <div className="chart-plot">
                                        {score === null ? (
                                            <span className="pb-1 text-xs text-slate-500">
                                                <span aria-hidden="true">
                                                    —
                                                </span>
                                                <span className="sr-only">
                                                    Erantzunik gabe
                                                </span>
                                            </span>
                                        ) : (
                                            <div
                                                className="chart-bar"
                                                style={{
                                                    height: `${(score / skillScale.max) * 100}%`,
                                                }}
                                            >
                                                <span className="chart-score text-xs font-semibold text-slate-700">
                                                    {score}
                                                    <span className="sr-only">
                                                        {' '}
                                                        / {skillScale.max}
                                                    </span>
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                    <div className="flex flex-1 flex-col justify-between px-1 pt-2 text-center text-xs text-slate-700 [overflow-wrap:anywhere]">
                                        <span>{label}</span>
                                        {date && (
                                            <time
                                                dateTime={date.value}
                                                className="mt-0.5 block text-slate-500"
                                            >
                                                {date.label}
                                            </time>
                                        )}
                                    </div>
                                </li>
                            ))}
                        </ol>
                    </div>
                </div>
            </figure>
        </div>
    );
}
