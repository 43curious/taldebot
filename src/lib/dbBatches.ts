// Keep multi-row statements and ID lookups bounded for large rosters.
export function* rowBatches<T>(rows: readonly T[]) {
    for (let offset = 0; offset < rows.length; offset += 100)
        yield rows.slice(offset, offset + 100);
}
