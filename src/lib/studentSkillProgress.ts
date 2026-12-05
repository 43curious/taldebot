import { inArray } from 'drizzle-orm';
import { questionnaireVersions } from '../../db/schema';
import type { TeacherAccess } from './access';
import { moduleEvaluationSummary } from './moduleEvaluation';
import { studentReflections } from './reflections';
import type { DataSession } from './studentIdentity';

/**
 * A student's skills at the start of each evaluated project (team survey) and
 * at its evaluation, newest first, computed as in the evaluation report.
 */
export async function studentSkillProgress(
    db: DataSession,
    access: TeacherAccess,
    studentId: number,
) {
    const rows = await studentReflections(db, access, studentId);
    const versions = rows.length
        ? await db.query.questionnaireVersions.findMany({
              where: inArray(
                  questionnaireVersions.id,
                  rows.map(({ response }) => response.versionId),
              ),
          })
        : [];
    return rows.flatMap(({ survey, response }) => {
        const questions =
            versions.find((version) => version.id === response.versionId)
                ?.questions ?? [];
        if (!survey.assignmentSnapshot) return [];
        const team = moduleEvaluationSummary(
            survey.assignmentSnapshot,
            questions,
            [response],
        ).find((row) =>
            row.members.some((person) => person.studentId === studentId),
        );
        const skills =
            team?.members.find((person) => person.studentId === studentId)
                ?.progress ?? [];
        if (!skills.some((skill) => skill.final !== null)) return [];
        return [
            {
                surveyId: survey.id,
                projectId: survey.originProjectId,
                teamNumber: team!.teamNumber,
                name: survey.projectName || survey.name,
                submittedAt: response.submittedAt,
                skills,
            },
        ];
    });
}

export type StudentSkillProgress = Awaited<
    ReturnType<typeof studentSkillProgress>
>[number];
