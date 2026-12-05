import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Wraps a database so code inside `run` uses another one instead. Every module
 * keeps importing the same `db`; only the request that opted in is redirected.
 */
export function scopedDatabase<Database extends object>(main: Database) {
    const scope = new AsyncLocalStorage<Database>();
    const db = new Proxy(main, {
        get(target, key) {
            const current = scope.getStore() ?? target;
            const value = Reflect.get(current, key, current);
            return typeof value === 'function' ? value.bind(current) : value;
        },
    });
    return {
        db,
        run: <T>(database: Database, task: () => Promise<T>) =>
            scope.run(database, task),
        active: () => scope.getStore() !== undefined,
    };
}
