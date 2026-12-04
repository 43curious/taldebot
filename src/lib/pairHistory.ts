import type { HistoryMode } from './trackingTypes';

export type PairHistory = {
    student1Id: number;
    student2Id: number;
    projects?: number;
};

export function indexPairHistory(history: PairHistory[]) {
    const partnerships = new Map<number, Map<number, number>>();
    for (const { student1Id, student2Id, projects = 1 } of history) {
        for (const [id, peer] of [
            [student1Id, student2Id],
            [student2Id, student1Id],
        ]) {
            const peers = partnerships.get(id) ?? new Map<number, number>();
            peers.set(peer, Math.max(peers.get(peer) ?? 0, projects));
            partnerships.set(id, peers);
        }
    }
    return partnerships;
}

export function historyScore(mode: HistoryMode, sharedProjects: number) {
    if (!sharedProjects) return 0;
    if (mode === 'variety') return -50 * sharedProjects;
    return mode === 'familiar' ? 50 : -25;
}
