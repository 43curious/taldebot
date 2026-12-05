import type { Question } from './questionnaires';

// Whom students want to work with, avoid or have worked with stays private
// while the teacher's access to it is under discussion. The team algorithm
// still uses the answers; teacher pages and exports leave them out. Teacher
// rules (derrigorrezko murrizketak) are the teacher's own and stay visible.
export const showStudentRelationships = false;

export const isRelationshipQuestion = (question: Question) =>
    question.type === 'preference' ||
    question.type === 'collaboration' ||
    question.type === 'activity-collaboration';

/** The questions a teacher may read the answers to. */
export const teacherVisibleQuestions = (questions: Question[]) =>
    showStudentRelationships
        ? questions
        : questions.filter((question) => !isRelationshipQuestion(question));

// A project's team survey only feeds team formation: teachers follow who has
// answered, and read skills through the student report and the evaluation.
export const answersReviewable = (survey: {
    kind: 'preparation' | 'reflection';
    projectId: number | null;
}) => survey.kind === 'reflection' || survey.projectId === null;
