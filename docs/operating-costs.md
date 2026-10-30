# Operating-cost planning

Costs depend on the installation's hosting, database, mail service and domain arrangements. This public guide contains no account-specific usage, billing data or live database inventory. It does not promise a free deployment or quote current provider prices.

## Build a usage estimate

Use a fictional workload to estimate:

- Teacher page visits and student survey submissions per month.
- Stored records and expected retention growth.
- Database work, including scanned rows where the provider bills for them.
- Request volume, transferred assets and server execution time.
- Deployment frequency, domain renewal and email delivery.

Application query counts and returned rows are performance measurements; they are not necessarily the provider's billing units. Local HTML sizes also do not establish billed network transfer. Check the actual service agreement and private billing dashboard before making a budget decision.

## Review privately

Keep the selected plan, quotas, spending alerts and actual usage in the installation's private operational records. Confirm how the provider handles exhausted allowances and include that behavior in operational planning.

Performance work can reduce unnecessary processing, but paying for a larger allowance does not diagnose application failures. See [measurement methodology](loading-measurements.md) and [synthetic local measurements](cleanup-measurements.md).
