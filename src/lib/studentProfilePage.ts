import {
    projectFilter,
    requireStudent,
    studentFilter,
    type TeacherAccess,
} from './access';
import { studentReflections } from './reflections';
import { loadStudentProfiles, type ProfileContext } from './studentProfiles';
import type { DataSession } from './studentIdentity';

export async function loadStudentProfilePage(
    db: DataSession,
    access: TeacherAccess,
    studentId: number,
    context: ProfileContext,
    preloadedReflections?: Awaited<ReturnType<typeof studentReflections>>,
) {
    requireStudent(access, studentId);
    const [profiles, reflections, peers, projects] = await Promise.all([
        loadStudentProfiles(db, access, [studentId], context),
        preloadedReflections ?? studentReflections(db, access, studentId),
        db.query.studentRecords.findMany({
            where: studentFilter(access),
            columns: { id: true, name: true },
            orderBy: (row, { asc }) => [asc(row.name)],
        }),
        db.query.projects.findMany({
            where: projectFilter(access),
            columns: {
                id: true,
                name: true,
                archivedAt: true,
                academicPeriod: true,
                collectionYear: true,
            },
        }),
    ]);
    return {
        profile: profiles.get(studentId),
        reflections,
        peers,
        contextProjects: projects,
    };
}
