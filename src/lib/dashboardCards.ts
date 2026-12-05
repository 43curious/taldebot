import type { loadDashboard } from './projectData';
import { isArchivedProject } from './projectLifecycle';

/** grouping → grouped → evaluating → evaluated → archived. */
export type ProjectStage =
    'grouping' | 'grouped' | 'evaluating' | 'evaluated' | 'archived';
/** The dashboard tab a card is listed under. */
export type DashboardView = 'active' | 'evaluation' | 'archived';

type DashboardProject = Awaited<ReturnType<typeof loadDashboard>>[number];

export function dashboardCard(project: DashboardProject) {
    const evaluationOnly = Boolean(project.surveySettings?.evaluationOnly);
    const { active } = project;
    const evaluationSurvey =
        active?.survey.kind === 'reflection' ? active.survey.id : null;
    const totalStudents = active?.total ?? project.totalStudents;
    const completedStudents = active?.completed ?? project.completedStudents;
    const percentage = active
        ? totalStudents
            ? Math.round((completedStudents / totalStudents) * 100)
            : 0
        : project.percentage;
    const evaluationDone =
        Boolean(active?.survey.closedAt) ||
        (totalStudents > 0 && completedStudents >= totalStudents);
    const stage: ProjectStage = isArchivedProject(project)
        ? 'archived'
        : evaluationOnly || evaluationSurvey
          ? evaluationSurvey && evaluationDone
              ? 'evaluated'
              : 'evaluating'
          : project.hasAssignment
            ? 'grouped'
            : 'grouping';
    // The title opens what matters in each stage: survey progress, teams,
    // evaluation progress or its results (the survey page shows whichever applies).
    const href =
        stage === 'grouping'
            ? `/admin/monitor/${project.id}`
            : stage === 'grouped'
              ? `/admin/teams/${project.id}`
              : evaluationSurvey
                ? `/admin/surveys/${evaluationSurvey}`
                : stage === 'archived'
                  ? `/admin/teams/${project.id}`
                  : `/admin/teams/${project.id}/reflection`;
    const view: DashboardView =
        stage === 'grouping' || stage === 'grouped'
            ? 'active'
            : stage === 'archived'
              ? 'archived'
              : 'evaluation';
    return {
        ...project,
        stage,
        href,
        view,
        evaluationOnly,
        /** Everyone answered the team survey: the card offers to form teams. */
        surveyComplete:
            stage === 'grouping' &&
            totalStudents > 0 &&
            completedStudents >= totalStudents,
        totalStudents,
        completedStudents,
        percentage,
    };
}
