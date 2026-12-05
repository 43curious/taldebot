import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Minus, Plus, Scan, Search, SlidersHorizontal, X } from 'lucide-react';
import GraphCanvas from './GraphCanvas';
import type { GraphHandle } from './GraphCanvas';
import type { Relationship, RelationshipKind } from '../lib/tracking';
import type { GraphStudent } from '../lib/studentReport';
import { assessmentGroups } from '../lib/studentReport';
import './ClassGraph.css';
import {
    graphSkills,
    connectionDirections,
    graphRelationships,
    relationshipKey,
    relationshipKinds,
    selectedConnections,
    type DirectionFilter,
    graphSkillScore,
    incomingPreferences,
    graphTeamResultLabel,
    teamPalette,
    type GraphTeamResult,
} from '../lib/sociogram';
import type { PreferenceKind } from '../lib/trackingTypes';
import { entryLabel } from '../lib/entryProvenance';

interface Props {
    students: GraphStudent[];
    relationships: Relationship[];
    fullScreen?: boolean;
    sourceLabel?: string;
    noSurvey?: boolean;
    teamResults?: GraphTeamResult[];
    activitySelected?: boolean;
}
export default function ClassGraph({
    students: roster,
    relationships: links,
    fullScreen = false,
    sourceLabel,
    noSurvey = false,
    teamResults = [],
    activitySelected = false,
}: Props) {
    const students = useMemo(
        () =>
            roster.filter(
                (student) =>
                    !student.isExcluded &&
                    student.profile?.inSurveyAudience !== false,
            ),
        [roster],
    );
    const relationships = useMemo(
        () => graphRelationships(students, links),
        [students, links],
    );
    const [selectedId, setSelectedId] = useState<number | null>(null);
    const [kind, setKind] = useState<RelationshipKind | 'all'>('all');
    const [direction, setDirection] = useState<DirectionFilter>('both');
    const [search, setSearch] = useState('');
    const [collaborationView, setCollaborationView] = useState('all');
    const [toolsOpen, setToolsOpen] = useState(false);
    const [skill, setSkill] = useState('');
    const [minimum, setMinimum] = useState(7);
    const [incomingKind, setIncomingKind] = useState<PreferenceKind | ''>('');
    const [teamResultId, setTeamResultId] = useState(
        () =>
            teamResults.find((result) => result.kind === 'confirmed')?.id ?? '',
    );
    const teamResult = teamResults.find((result) => result.id === teamResultId);
    const teamColors = useMemo(
        () =>
            new Map(
                teamResult?.teams.flatMap((team, index) =>
                    team.studentIds.map(
                        (id) =>
                            [
                                id,
                                {
                                    teamNumber: team.teamNumber,
                                    color: teamPalette[
                                        index % teamPalette.length
                                    ],
                                },
                            ] as const,
                    ),
                ) ?? [],
            ),
        [teamResult],
    );
    const highlightedIds = useMemo(
        () =>
            skill
                ? new Set(
                      students
                          .filter((student) => {
                              const value = graphSkillScore(student, skill);
                              return value !== null && value >= minimum;
                          })
                          .map((student) => student.id),
                  )
                : undefined,
        [students, skill, minimum],
    );
    const incomingSummary = useMemo(
        () =>
            incomingKind
                ? incomingPreferences(students, relationships, incomingKind)
                : undefined,
        [students, relationships, incomingKind],
    );
    const canvasRef = useRef<GraphHandle>(null);
    const controlId = useId().replace(/:/g, '');
    const studentMap = useMemo(
        () => new Map(students.map((student) => [student.id, student])),
        [students],
    );
    const selected =
        selectedId === null ? undefined : studentMap.get(selectedId);
    const edges = useMemo(
        () =>
            selectedConnections(
                relationships,
                selectedId,
                kind,
                kind === 'restriction' ? 'both' : direction,
            ),
        [relationships, selectedId, kind, direction],
    );
    const matchingIds = useMemo(
        () =>
            new Set(
                students
                    .filter((student) =>
                        student.name
                            .toLocaleLowerCase('eu')
                            .includes(search.trim().toLocaleLowerCase('eu')),
                    )
                    .map((student) => student.id),
            ),
        [students, search],
    );
    useEffect(() => {
        function escape(event: KeyboardEvent) {
            if (event.key === 'Escape') {
                setSelectedId(null);
                setToolsOpen(false);
            }
        }
        document.addEventListener('keydown', escape);
        return () => document.removeEventListener('keydown', escape);
    }, []);

    return (
        <div
            className={`class-graph ${fullScreen ? 'class-graph-full' : 'class-graph-embedded'}`}
            role="region"
            aria-label="Klasearen harremanen mapa"
        >
            <GraphCanvas
                ref={canvasRef}
                students={students}
                relationships={relationships}
                edges={edges}
                selectedId={selectedId}
                matchingIds={matchingIds}
                highlightedIds={highlightedIds}
                teamColors={teamResult ? teamColors : undefined}
                incomingCounts={incomingSummary?.counts}
                onSelect={setSelectedId}
            />
            {!students.length && (
                <div className="graph-empty">
                    <p>Ez dago ikasle aktiborik mapa erakusteko.</p>
                </div>
            )}
            {students.length > 0 && (
                <>
                    <div
                        className="graph-tools"
                        data-open={toolsOpen || undefined}
                    >
                        <button
                            type="button"
                            className="graph-icon-button graph-surface"
                            aria-label="Mapa iragazi"
                            aria-expanded={toolsOpen}
                            aria-controls={`${controlId}-tools`}
                            onClick={() => setToolsOpen((value) => !value)}
                        >
                            <SlidersHorizontal size={17} />
                        </button>
                        {toolsOpen && (
                            <div
                                id={`${controlId}-tools`}
                                className="graph-tool-panel graph-surface"
                            >
                                <div className="teacher-label">
                                    <label
                                        htmlFor={`${controlId}-search`}
                                        className="flex items-center gap-2"
                                    >
                                        <Search size={13} /> Bilatu ikaslea
                                    </label>
                                    <input
                                        id={`${controlId}-search`}
                                        type="search"
                                        value={search}
                                        onChange={(event) =>
                                            setSearch(event.target.value)
                                        }
                                        placeholder="Ikaslearen izena"
                                    />
                                </div>
                                {search && (
                                    <div className="graph-search-results">
                                        {students
                                            .filter((student) =>
                                                matchingIds.has(student.id),
                                            )
                                            .map((student) => (
                                                <button
                                                    type="button"
                                                    key={student.id}
                                                    onClick={() => {
                                                        setSelectedId(
                                                            student.id,
                                                        );
                                                        setSearch('');
                                                        setToolsOpen(false);
                                                    }}
                                                >
                                                    {student.name}
                                                </button>
                                            ))}
                                        {!matchingIds.size && (
                                            <p role="status">
                                                Ez da ikaslerik aurkitu.
                                            </p>
                                        )}
                                    </div>
                                )}
                                <div className="teacher-label">
                                    <label htmlFor={`${controlId}-kind`}>
                                        Mapako lotura mota
                                    </label>
                                    <select
                                        id={`${controlId}-kind`}
                                        value={kind}
                                        onChange={(event) =>
                                            setKind(
                                                event.target
                                                    .value as typeof kind,
                                            )
                                        }
                                    >
                                        <option value="all">
                                            Mota guztiak
                                        </option>
                                        {Object.entries(relationshipKinds).map(
                                            ([id, appearance]) => (
                                                <option key={id} value={id}>
                                                    {appearance.label}
                                                </option>
                                            ),
                                        )}
                                    </select>
                                </div>
                                <div className="teacher-label">
                                    <label htmlFor={`${controlId}-direction`}>
                                        Hautatutako ikaslearekiko noranzkoa
                                    </label>
                                    <select
                                        id={`${controlId}-direction`}
                                        value={
                                            kind === 'restriction'
                                                ? 'both'
                                                : direction
                                        }
                                        disabled={kind === 'restriction'}
                                        onChange={(event) =>
                                            setDirection(
                                                event.target
                                                    .value as DirectionFilter,
                                            )
                                        }
                                    >
                                        <option value="both">
                                            Irteerakoak eta sarrerakoak
                                        </option>
                                        <option value="outgoing">
                                            Irteerakoak soilik
                                        </option>
                                        <option value="incoming">
                                            Sarrerakoak soilik
                                        </option>
                                        <option value="reciprocal">
                                            Elkarrekikoak soilik
                                        </option>
                                    </select>
                                </div>
                                <div className="teacher-label">
                                    <label htmlFor={`${controlId}-skill`}>
                                        Gaitasunaren autoebaluazioa
                                    </label>
                                    <select
                                        id={`${controlId}-skill`}
                                        value={skill}
                                        onChange={(event) =>
                                            setSkill(event.target.value)
                                        }
                                    >
                                        <option value="">
                                            Nabarmendu gabe
                                        </option>
                                        {graphSkills
                                            .filter(
                                                (item) =>
                                                    item.key !== 'motivation' ||
                                                    students.some(
                                                        (student) =>
                                                            student.profile
                                                                ?.motivationInContext,
                                                    ),
                                            )
                                            .map((item) => (
                                                <option
                                                    key={item.name}
                                                    value={item.name}
                                                >
                                                    {item.label}
                                                </option>
                                            ))}
                                    </select>
                                </div>
                                {skill && (
                                    <div className="teacher-label">
                                        <label htmlFor={`${controlId}-minimum`}>
                                            Gutxieneko puntuazioa · 1–10
                                        </label>
                                        <input
                                            id={`${controlId}-minimum`}
                                            type="number"
                                            min={1}
                                            max={10}
                                            step={1}
                                            value={minimum}
                                            onChange={(event) => {
                                                const value = Number(
                                                    event.target.value,
                                                );
                                                if (
                                                    Number.isInteger(value) &&
                                                    value >= 1 &&
                                                    value <= 10
                                                )
                                                    setMinimum(value);
                                            }}
                                        />
                                        <p className="text-xs leading-relaxed text-slate-500">
                                            {highlightedIds?.size ?? 0} /{' '}
                                            {students.length} · Urdina:
                                            ikaslearen autoebaluazioa, ez
                                            gaitasun objektiboaren sailkapena.
                                            Erantzunik gabekoak ez dira
                                            nabarmentzen.
                                        </p>
                                    </div>
                                )}
                                <div className="teacher-label">
                                    <label htmlFor={`${controlId}-incoming`}>
                                        Sarrerako aukeren kopuruak
                                    </label>
                                    <select
                                        id={`${controlId}-incoming`}
                                        value={incomingKind}
                                        onChange={(event) =>
                                            setIncomingKind(
                                                event.target.value as
                                                    PreferenceKind | '',
                                            )
                                        }
                                    >
                                        <option value="">Kopururik gabe</option>
                                        {(
                                            [
                                                'comfort',
                                                'preferWith',
                                                'preferAvoid',
                                            ] as const
                                        ).map((value) => (
                                            <option key={value} value={value}>
                                                {relationshipKinds[value].label}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                {incomingSummary && (
                                    <div className="text-xs text-slate-600">
                                        <p>
                                            {incomingSummary.respondents} /{' '}
                                            {incomingSummary.total} ikasleren
                                            erantzunak testuinguru honetan.
                                            Erantzunik eza ez da baztertzea.
                                        </p>
                                        <ul className="mt-3 space-y-2">
                                            {students
                                                .filter((student) =>
                                                    incomingSummary.counts.has(
                                                        student.id,
                                                    ),
                                                )
                                                .sort(
                                                    (a, b) =>
                                                        (incomingSummary.counts.get(
                                                            b.id,
                                                        ) ?? 0) -
                                                            (incomingSummary.counts.get(
                                                                a.id,
                                                            ) ?? 0) ||
                                                        a.name.localeCompare(
                                                            b.name,
                                                        ),
                                                )
                                                .map((student) => (
                                                    <li
                                                        key={student.id}
                                                        className="flex items-center justify-between gap-2"
                                                    >
                                                        <button
                                                            type="button"
                                                            className="min-h-11 text-left"
                                                            onClick={() => {
                                                                setSelectedId(
                                                                    student.id,
                                                                );
                                                                setToolsOpen(
                                                                    false,
                                                                );
                                                            }}
                                                        >
                                                            {student.name}
                                                        </button>
                                                        <span>
                                                            {incomingSummary.counts.get(
                                                                student.id,
                                                            ) ?? 0}
                                                        </span>
                                                    </li>
                                                ))}
                                        </ul>
                                    </div>
                                )}
                                {activitySelected &&
                                    (teamResults.length ? (
                                        <div className="teacher-label">
                                            <label
                                                htmlFor={`${controlId}-teams`}
                                            >
                                                Taldeen emaitza
                                            </label>
                                            <select
                                                id={`${controlId}-teams`}
                                                value={teamResultId}
                                                onChange={(event) =>
                                                    setTeamResultId(
                                                        event.target.value,
                                                    )
                                                }
                                            >
                                                <option value="">
                                                    Talde-kolorerik gabe
                                                </option>
                                                {teamResults.map((result) => (
                                                    <option
                                                        key={result.id}
                                                        value={result.id}
                                                    >
                                                        {graphTeamResultLabel(
                                                            result,
                                                        )}
                                                    </option>
                                                ))}
                                            </select>
                                            {teamResult && (
                                                <>
                                                    <p className="text-xs leading-relaxed text-slate-500">
                                                        {teamResult.projectName}{' '}
                                                        ·{' '}
                                                        {new Date(
                                                            teamResult.kind ===
                                                                'confirmed'
                                                                ? teamResult.confirmedAt
                                                                : teamResult.createdAt,
                                                        ).toLocaleDateString(
                                                            'eu-ES',
                                                        )}
                                                        {teamResult.kind ===
                                                            'draft' &&
                                                            ' · Gordetako zirriborroa; ez da berretsitako esleipena.'}
                                                    </p>
                                                    <ul className="mt-2 space-y-2 text-xs text-slate-600">
                                                        {teamResult.teams.map(
                                                            (team, index) => (
                                                                <li
                                                                    key={
                                                                        team.teamNumber
                                                                    }
                                                                    className="flex items-center gap-2"
                                                                >
                                                                    <span
                                                                        aria-hidden="true"
                                                                        className="h-2 w-2 rounded-full"
                                                                        style={{
                                                                            background:
                                                                                teamPalette[
                                                                                    index %
                                                                                        teamPalette.length
                                                                                ],
                                                                        }}
                                                                    />
                                                                    {
                                                                        team.teamNumber
                                                                    }
                                                                    . taldea ·{' '}
                                                                    {
                                                                        team
                                                                            .studentIds
                                                                            .length
                                                                    }{' '}
                                                                    ikasle
                                                                </li>
                                                            ),
                                                        )}
                                                    </ul>
                                                    <p className="text-xs leading-relaxed text-slate-500">
                                                        Kolorea: taldea. Urdina:
                                                        hautatutako
                                                        autoebaluazioa. Lotura
                                                        berde/gorriak:
                                                        hautatutako ikaslearen
                                                        hobespenak.
                                                    </p>
                                                </>
                                            )}
                                        </div>
                                    ) : (
                                        <p className="text-xs text-slate-500">
                                            Ez dago gordetako taldeen emaitzarik
                                            hautatutako inkesta / jardueran.
                                        </p>
                                    ))}
                                <p className="text-xs leading-relaxed text-slate-400">
                                    Irakaslearentzako informazio pribatua.
                                </p>
                            </div>
                        )}
                    </div>
                    <div
                        className="graph-zoom graph-surface"
                        aria-label="Maparen zooma"
                    >
                        <button
                            type="button"
                            className="graph-icon-button"
                            aria-label="Hurbildu"
                            onClick={() => canvasRef.current?.zoom(1.25)}
                        >
                            <Plus size={17} />
                        </button>
                        <button
                            type="button"
                            className="graph-icon-button"
                            aria-label="Urrundu"
                            onClick={() => canvasRef.current?.zoom(0.8)}
                        >
                            <Minus size={17} />
                        </button>
                        <button
                            type="button"
                            className="graph-icon-button"
                            aria-label="Mapa egokitu"
                            onClick={() => canvasRef.current?.fit()}
                        >
                            <Scan size={16} />
                        </button>
                    </div>
                    <div className="graph-caption">
                        <p>
                            {students.length} ikasle
                            {sourceLabel && ` · ${sourceLabel}`}
                        </p>
                        {activitySelected && (
                            <p>
                                {teamResult
                                    ? `${teamResult.teams.length} talde erakutsita · ${graphTeamResultLabel(teamResult)}`
                                    : teamResults.length
                                      ? 'Taldeen emaitzak: aukeratu maparen iragazkietan.'
                                      : 'Ez dago gordetako taldeen emaitzarik hautatutako inkesta / jardueran.'}
                            </p>
                        )}
                        {skill && (
                            <p>
                                Urdina: autoebaluazioa ≥ {minimum}/10 · Ez da
                                gaitasun objektiboaren sailkapena.
                            </p>
                        )}

                        <p>
                            {noSurvey
                                ? 'Klase honetako inkesta-daturik ez dago oraindik. Eskatu ikasleei eguneratzea beren jarraipen-fitxatik.'
                                : relationships.length
                                  ? 'Klik egin ikasle batean fokua jartzeko'
                                  : 'Ez dago harreman-daturik oraindik.'}
                        </p>
                    </div>
                </>
            )}
            <span className="sr-only" role="status">
                {selected
                    ? `${selected.name}. Ikaslearen txostena irekita. ${edges.length} lotura ikusgai.`
                    : ''}
            </span>
            {selected && (
                <aside
                    className="graph-report graph-surface"
                    aria-label={`${selected.name}: ikaslearen txostena`}
                >
                    <div className="graph-report-heading">
                        <div className="min-w-0">
                            <p className="text-xs text-slate-400">
                                Ikaslearen txostena
                            </p>
                            <h2 className="mt-1 text-lg leading-snug text-slate-900">
                                {selected.name}
                            </h2>
                        </div>
                        <button
                            type="button"
                            className="graph-icon-button"
                            onClick={() => setSelectedId(null)}
                            aria-label="Txostena itxi"
                        >
                            <X size={17} />
                        </button>
                    </div>
                    <div className="graph-report-body">
                        {selected.profile && (
                            <p className="mb-3 text-xs text-slate-500">
                                {selected.profile.label}
                                <br />
                                {selected.profile.assessmentAt
                                    ? new Date(
                                          selected.profile.assessmentAt,
                                      ).toLocaleDateString('eu-ES')
                                    : 'Data ezezaguna'}{' '}
                                · {selected.profile.assessmentVersion} ·{' '}
                                {selected.profile.assessmentSource ||
                                    'Autoebaluaziorik gabe'}
                            </p>
                        )}
                        <p
                            className={`text-xs ${selected.hasCompleted ? 'text-teal-700' : 'text-slate-500'}`}
                        >
                            {selected.profile
                                ? selected.assessment
                                    ? 'Datatutako autoebaluazioa'
                                    : 'Autoebaluaziorik gabe'
                                : selected.hasSurvey === false
                                  ? 'Inkesta-daturik gabe'
                                  : selected.hasCompleted
                                    ? 'Inkesta osatuta'
                                    : 'Oraindik ez du inkesta bete.'}
                        </p>
                        {selected.profile?.inSurveyAudience === false && (
                            <p className="mt-2 text-xs text-slate-500">
                                Ez da hautatutako inkestaren audientziakoa.
                            </p>
                        )}
                        {(selected.email ||
                            selected.tutor ||
                            selected.division) && (
                            <dl className="graph-student-details">
                                {selected.email && (
                                    <>
                                        <dt>Emaila</dt>
                                        <dd>{selected.email}</dd>
                                    </>
                                )}
                                {selected.tutor && (
                                    <>
                                        <dt>Tutorea</dt>
                                        <dd>{selected.tutor}</dd>
                                    </>
                                )}
                                {selected.division && (
                                    <>
                                        <dt>Adarra</dt>
                                        <dd>
                                            {selected.division
                                                .charAt(0)
                                                .toUpperCase() +
                                                selected.division
                                                    .slice(1)
                                                    .replace(/-/g, ' ')}
                                        </dd>
                                    </>
                                )}
                            </dl>
                        )}
                        {Boolean(selected.profile?.memberships?.length) && (
                            <div className="mt-4 space-y-1 text-xs text-slate-500">
                                {selected.profile?.memberships?.map(
                                    (membership, index) => (
                                        <p
                                            key={`${membership.className}-${index}`}
                                        >
                                            {membership.className} ·{' '}
                                            {membership.year}. maila ·{' '}
                                            {membership.academicPeriod}
                                        </p>
                                    ),
                                )}
                            </div>
                        )}
                        <details className="graph-report-section" open>
                            <summary>
                                Mapan ikusgai dauden loturak ({edges.length})
                            </summary>
                            {edges.length > 0 && (
                                <div
                                    className="graph-legend"
                                    role="group"
                                    aria-label="Ikusgai dauden loturen legenda"
                                >
                                    {[
                                        ...new Set(
                                            edges.map((edge) => edge.kind),
                                        ),
                                    ].map((kind) => (
                                        <span key={kind}>
                                            <i
                                                aria-hidden="true"
                                                style={{
                                                    background:
                                                        relationshipKinds[kind]
                                                            .color,
                                                }}
                                            />
                                            {relationshipKinds[kind].label}
                                        </span>
                                    ))}
                                    {[
                                        ...new Set(
                                            edges.map((edge) => edge.direction),
                                        ),
                                    ].map((direction) => (
                                        <span key={direction}>
                                            <svg
                                                aria-hidden="true"
                                                width="22"
                                                height="8"
                                                viewBox="0 0 22 8"
                                            >
                                                <line
                                                    x1="0"
                                                    x2="22"
                                                    y1="4"
                                                    y2="4"
                                                    stroke="currentColor"
                                                    strokeDasharray={
                                                        connectionDirections[
                                                            direction
                                                        ].dash
                                                    }
                                                />
                                            </svg>
                                            {
                                                connectionDirections[direction]
                                                    .label
                                            }
                                        </span>
                                    ))}
                                </div>
                            )}
                            {edges.length ? (
                                <ul>
                                    {edges.map((edge) => {
                                        const source = studentMap.get(
                                            edge.source,
                                        );
                                        const target = studentMap.get(
                                            edge.target,
                                        );
                                        const peer =
                                            edge.source === selected.id
                                                ? target
                                                : source;
                                        return (
                                            <li key={relationshipKey(edge)}>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        peer &&
                                                        setSelectedId(peer.id)
                                                    }
                                                >
                                                    <span>
                                                        {source?.name}{' '}
                                                        {edge.kind ===
                                                        'restriction'
                                                            ? '·'
                                                            : '→'}{' '}
                                                        {target?.name}
                                                    </span>
                                                    <span
                                                        className="text-xs"
                                                        style={{
                                                            color: relationshipKinds[
                                                                edge.kind
                                                            ].color,
                                                        }}
                                                    >
                                                        {
                                                            relationshipKinds[
                                                                edge.kind
                                                            ].label
                                                        }{' '}
                                                        ·{' '}
                                                        {
                                                            connectionDirections[
                                                                edge.direction
                                                            ].label
                                                        }
                                                    </span>
                                                </button>
                                                {(edge.submittedAt ||
                                                    edge.sourceLabel) && (
                                                    <p className="pb-2 text-[11px] leading-relaxed text-slate-500">
                                                        {edge.submittedAt
                                                            ? new Date(
                                                                  edge.submittedAt,
                                                              ).toLocaleDateString(
                                                                  'eu-ES',
                                                              )
                                                            : 'Data ezezaguna'}
                                                        {edge.sourceLabel &&
                                                            ` · ${edge.sourceLabel}`}
                                                    </p>
                                                )}
                                            </li>
                                        );
                                    })}
                                </ul>
                            ) : (
                                <p className="py-2 text-xs text-slate-500">
                                    Ez dago iragazki hauekin bat datorren
                                    loturarik.
                                </p>
                            )}
                        </details>
                        <section
                            className="graph-assessment"
                            aria-label="Autoebaluazioa"
                        >
                            <h3>Autoebaluazioa</h3>
                            <p className="graph-assessment-note">
                                Ikasleak bere buruari emandako puntuazioa · 1–10
                            </p>
                            {selected.assessment ? (
                                assessmentGroups(selected.assessment).map(
                                    (group) => (
                                        <div
                                            className="graph-skill-group"
                                            key={group.label}
                                        >
                                            <h4>{group.label}</h4>
                                            <dl>
                                                {group.skills
                                                    .filter(
                                                        (skill) =>
                                                            !selected.profile ||
                                                            selected.profile
                                                                .motivationInContext ||
                                                            skill.key !==
                                                                'motivation',
                                                    )
                                                    .map((skill) => (
                                                        <div
                                                            className="graph-skill-row"
                                                            key={skill.key}
                                                        >
                                                            <dt>
                                                                {skill.label}
                                                            </dt>
                                                            <dd>
                                                                {skill.score ===
                                                                null ? (
                                                                    <span
                                                                        className="text-slate-400"
                                                                        aria-label="Erantzunik gabe"
                                                                    >
                                                                        —
                                                                    </span>
                                                                ) : (
                                                                    <>
                                                                        <span
                                                                            className="graph-skill-track"
                                                                            aria-hidden="true"
                                                                        >
                                                                            <span
                                                                                style={{
                                                                                    width: `${skill.score * 10}%`,
                                                                                }}
                                                                            />
                                                                        </span>
                                                                        <span className="graph-skill-score">
                                                                            {
                                                                                skill.score
                                                                            }
                                                                            <span className="text-slate-400">
                                                                                {' '}
                                                                                /
                                                                                10
                                                                            </span>
                                                                        </span>
                                                                    </>
                                                                )}
                                                            </dd>
                                                        </div>
                                                    ))}
                                            </dl>
                                        </div>
                                    ),
                                )
                            ) : (
                                <p className="mt-3 text-xs leading-relaxed text-slate-400">
                                    Ez dago autoebaluazio-erantzunik oraindik.
                                </p>
                            )}
                        </section>
                        {selected.profile && (
                            <section className="graph-report-section">
                                <h3>
                                    Ikasleek adierazitako benetako elkarlana
                                </h3>
                                <p className="text-xs leading-relaxed text-slate-500">
                                    Ikaslearen adierazpena eta talde-esleipena
                                    iturri desberdinak dira. Erantzunik eza ez
                                    da inoiz elkarrekin lan egin ez izana.
                                </p>
                                <label
                                    className="teacher-label mt-3"
                                    htmlFor={`${controlId}-collaboration`}
                                >
                                    Adierazpenak
                                </label>
                                <select
                                    id={`${controlId}-collaboration`}
                                    className="mt-2 w-full"
                                    value={collaborationView}
                                    onChange={(event) =>
                                        setCollaborationView(event.target.value)
                                    }
                                >
                                    <option value="all">
                                        Adierazpen guztiak
                                    </option>
                                    <option value="worked">
                                        Benetan elkarrekin lan egin (adierazita)
                                    </option>
                                    <option value="never">
                                        Inoiz ez elkarrekin lan egin
                                        (adierazita)
                                    </option>
                                </select>
                                <ul>
                                    {selected.profile.collaborations
                                        ?.filter(
                                            (row) =>
                                                collaborationView === 'all' ||
                                                row.answer ===
                                                    collaborationView,
                                        )
                                        .slice(0, 12)
                                        .map((row, index) => (
                                            <li
                                                key={index}
                                                className="py-2 text-xs text-slate-600"
                                            >
                                                <p>
                                                    {row.incoming
                                                        ? `${row.peerName} → ${selected.name}`
                                                        : `${selected.name} → ${row.peerName}`}{' '}
                                                    ·{' '}
                                                    {row.answer === 'worked'
                                                        ? 'Elkarrekin lan egin dute (adierazita)'
                                                        : 'Inoiz ez dute elkarrekin lan egin (adierazita)'}
                                                </p>
                                                <p className="mt-1 text-slate-400">
                                                    {new Date(
                                                        row.submittedAt,
                                                    ).toLocaleDateString(
                                                        'eu-ES',
                                                    )}{' '}
                                                    · {row.surveyName} ·{' '}
                                                    {row.questionnaireVersion}
                                                    {' · '}
                                                    {entryLabel(
                                                        row.entryProvenance,
                                                    )}
                                                </p>
                                            </li>
                                        ))}
                                </ul>
                                {!selected.profile.collaborations?.length && (
                                    <p className="mt-2 text-xs text-slate-500">
                                        Ez dago elkarlan-adierazpenik
                                        testuinguru honetan.
                                    </p>
                                )}
                            </section>
                        )}
                        {selected.profile && (
                            <section className="graph-report-section">
                                <h3>Berretsitako esleipenak</h3>
                                <ul>
                                    {selected.profile.assignments.map((row) => (
                                        <li
                                            key={`${row.projectName}-${row.date}`}
                                            className="py-2 text-xs"
                                        >
                                            {row.projectName} ·{' '}
                                            {new Date(
                                                row.date,
                                            ).toLocaleDateString('eu-ES')}{' '}
                                            · {row.revision}. berrikuspena
                                            {row.peers?.length ? (
                                                <p className="mt-1 text-slate-500">
                                                    {row.peers.join(', ')}
                                                </p>
                                            ) : null}
                                        </li>
                                    ))}
                                </ul>
                                {!selected.profile.assignments.length && (
                                    <p className="text-xs text-slate-500">
                                        Ez dago esleipen-erregistrorik; horrek
                                        ez du frogatzen inoiz elkarrekin lan
                                        egin ez dutenik.
                                    </p>
                                )}
                                <details className="mt-3">
                                    <summary className="min-h-11 cursor-pointer text-xs text-slate-500">
                                        Elkarrekin esleipen-erregistrorik gabe
                                    </summary>
                                    <p className="mt-2 text-xs leading-relaxed text-slate-500">
                                        Egungo klaseko kide hauekin ez dago
                                        berretsitako esleipen partekaturik
                                        aukeratutako historia-datara arte.
                                        Horrek ez du frogatzen inoiz elkarrekin
                                        lan egin ez dutenik.
                                    </p>
                                    <ul className="mt-2 text-xs text-slate-600">
                                        {students
                                            .filter(
                                                (peer) =>
                                                    peer.id !== selected.id &&
                                                    !selected.profile?.assignedPeerIds?.includes(
                                                        peer.id,
                                                    ),
                                            )
                                            .map((peer) => (
                                                <li
                                                    key={peer.id}
                                                    className="py-1"
                                                >
                                                    {peer.name}
                                                </li>
                                            ))}
                                    </ul>
                                </details>
                                {selected.profile.needsReview && (
                                    <p className="mt-3 text-xs text-amber-700">
                                        Hobespenak berrikusteko eskatu.
                                    </p>
                                )}
                                <a
                                    href={selected.profile.href}
                                    className="mt-3 inline-flex min-h-11 items-center text-sm text-teal-700"
                                >
                                    Jarraipen osoa eta eguneratzea →
                                </a>
                            </section>
                        )}
                    </div>
                </aside>
            )}
        </div>
    );
}
