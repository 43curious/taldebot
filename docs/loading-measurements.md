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

## Remote and browser verification

Paired runs against the same remote database showed lower median load times for the dashboard and student profile under both teacher and master access. Paired reads also showed improvements for monitoring, team drafts and the survey, evaluation and module group lists. Batching can reduce remote calls while keeping the SQL statement count and results the same.

A signed-in teacher browser check covered the deployed dashboard, class roster, student reports and profiles, monitoring, saved teams, and the survey, evaluation and module group lists. All sampled responses were private and non-cacheable. The old graph URL redirects to the class roster, so its navigation includes a separate request. A mobile browser submission check used a synthetic local fixture and verified that the submitted results reached the teacher's report.

For deployment checks, record the initial visit separately from repeated visits. Capture time to first byte, download and browser parsing alongside the time for the page to become visible. `Server-Timing` separates session lookup, access and the route handler where available. Database time sums individual operations, so it can exceed request wall time when reads overlap. The query count reports SQL statements, including statements grouped into one call.

## Interpretation and remaining limits

The role comparison covers remote loaders. The deployed browser check covers the current release with a teacher account. The initial request may include hosting and network overhead. Confirm cold-start behavior with hosting logs when available. With a small sample, the 95th percentile can be the slowest observed request, so use more observations to establish a tail-latency target.

Earlier investigations observed intermittent failures and slow first visits. Local checks and successful repeated requests do not establish that every such problem is resolved. Further investigation must use authorized private evidence and a representative intended workflow; benchmarks must not create artificial student answers in a live installation.

Do not publish authentication material, diagnostic captures, live record counts, account grants, connection details or screenshots containing student information. Record any operational investigation privately and publish only a reviewed, non-identifying summary.
