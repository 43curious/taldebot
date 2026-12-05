import type { Question, QuestionAnswers } from './questionnaires';

// Plausible answers for sandbox students, valid for every question type. A
// seeded generator keeps one student's answers stable across resets.

function generator(seed: number) {
    let state = seed >>> 0 || 1;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const selfNotes = [
    'Muntaketaz arduratu naiz eta epeak bete ditut.',
    'Gidoia idatzi dut; antolaketan gehiago lagundu nezakeen.',
    'Soinua grabatu dut eta taldea koordinatzen lagundu dut.',
    'Ideia asko ekarri ditut, baina batzuetan berandu iritsi naiz.',
];
const peerNotes = [
    'Oso arduratsua eta beti prest laguntzeko.',
    'Ideia onak ekarri ditu; komunikazioa hobe daiteke.',
    'Lan teknikoan funtsezkoa izan da.',
    'Bileretan gutxi parte hartu du, baina bere zatia ondo egin du.',
    'Taldea antolatzen eta motibatzen asko lagundu du.',
];
const learningNotes = [
    'Lana hasieratik banatzea garrantzitsua dela ikasi dut.',
    'Elkarrekin erabakiak hartzea uste nuena baino errazagoa izan da.',
];

export function sandboxAnswers(
    questions: Question[],
    self: number,
    peerIds: number[],
): QuestionAnswers {
    const random = generator(self * 7919);
    const between = (min: number, max: number) =>
        min + Math.floor(random() * (max - min + 1));
    const pick = <T>(items: readonly T[]) =>
        items[between(0, items.length - 1)];
    const peers = peerIds.filter((id) => id !== self);
    const shuffled = [...peers].sort(() => random() - 0.5);
    // Preference choices never repeat a person across comfort, with and avoid.
    let next = 0;
    const take = (count: number) => {
        const chosen = shuffled.slice(next, next + count);
        next += chosen.length;
        return chosen;
    };
    const perPeer = <T>(value: () => T) =>
        Object.fromEntries(peers.map((id) => [String(id), value()]));

    const answers: QuestionAnswers = {};
    for (const question of questions) {
        const key = question.key;
        switch (question.type) {
            case 'skill':
                answers[key] = between(3, 9);
                break;
            case 'preference':
                answers[key] = take(
                    key === 'comfort'
                        ? 1
                        : key === 'preferWith'
                          ? between(0, 2)
                          : between(0, 1),
                );
                break;
            case 'collaboration':
                answers[key] = Object.fromEntries(
                    shuffled
                        .slice(0, between(0, 3))
                        .map((id) => [String(id), 'worked' as const]),
                );
                break;
            case 'self-score':
                answers[key] = between(6, 10);
                break;
            case 'peer-score':
                answers[key] = perPeer(() => between(5, 10));
                break;
            case 'self-comment':
                answers[key] = pick(selfNotes);
                break;
            case 'peer-comment':
                answers[key] = perPeer(() => pick(peerNotes));
                break;
            case 'agreement':
            case 'self-rating':
                answers[key] = between(3, 5) as 3 | 4 | 5;
                break;
            case 'peer-rating':
                answers[key] = perPeer(() => between(2, 5) as 2 | 3 | 4 | 5);
                break;
            case 'activity-collaboration':
                answers[key] = perPeer(() => 'yes' as const);
                break;
            case 'reflection-choice':
                answers[key] = 'no';
                break;
            case 'reflection-text':
            case 'text':
                answers[key] = random() < 0.6 ? pick(learningNotes) : '';
                break;
        }
    }
    return answers;
}
