# Loading and startup measurements

This public note retains the methodology and general findings from the performance work. Deployment-specific measurements, live data inventories, account scopes, record IDs and diagnostic captures belong in private operational records.

## General findings

- Public pages that do not need request-specific data are prerendered to avoid unnecessary server rendering.
- Dashboard counts are grouped and limited to authorized projects.
- Independent profile and team-page reads run concurrently where their dependencies allow it.
- Profile loaders omit unused historical payloads and private roster snapshots.
- Submission validation avoids loading prefilled profile values when the caller does not use them.
- Performance changes preserve current teaching responsibility, dated answers and explicit assignment history. They do not introduce an authorization cache.

## Reproducible local checks

Use synthetic data for public measurements:

```sh
npm run benchmark:data
npm run build
npm run benchmark:startup
```

The data benchmark uses a temporary database. The startup benchmark measures the built application in fresh local processes and compares repeated requests. Keep remote connection and mail-service fields empty in the local environment; see [local development](development.md).

Record the runtime version, fixture sizes, sample count and whether a value is a median or percentile. Compare the same dataset and environment. The earlier [cleanup measurements](cleanup-measurements.md) provide a synthetic-data comparison.

## Interpretation and remaining limits

Local file-database results do not establish deployed latency. A first request is not proof of a cold hosting container. Database-loader time, server processing, network time and browser rendering measure different parts of the experience.

Earlier investigations observed intermittent failures and slow first visits. Local checks and successful repeated requests do not establish that every such problem is resolved. Further investigation must use authorized private evidence and a representative intended workflow; benchmarks must not create artificial student answers in a live installation.

Do not publish authentication material, diagnostic captures, live record counts, account grants, connection details or screenshots containing student information. Record any operational investigation privately and publish only a reviewed, non-identifying summary.
