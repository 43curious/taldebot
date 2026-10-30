# Documentation security review

Reviewed on 30 October 2026.

## Scope

The current root README, all Markdown documentation under `docs/`, and the domain glossary in `CONTEXT.md` were reviewed for information exposure. Selected application code and the blank configuration template were consulted to check the guides against implemented behavior.

The review combined a manual read with pattern checks for private keys, common access-token formats, credential-bearing URLs, assigned secret values and personal survey links. No embedded credentials matching those checks were found in the resulting documentation. Pattern checks cannot detect every possible secret.

## Changes

- Replaced the main README with a Basque introduction to the teaching workflow.
- Added a documentation index, student guide, privacy guide and local development guide.
- Removed live installation inventories, production record IDs and deployment-specific diagnostic captures from public notes.
- Removed session-storage details, precise validity periods and account-recovery instructions from public documentation.
- Replaced account-specific performance and cost notes with general methodology. Synthetic local benchmark results remain available.

General architecture, schema ownership, permission expectations and migration guidance remain documented. They describe the project's behavior without providing working credentials or a live installation inventory. Local setup uses developer-chosen credentials and synthetic data.

## Publication rules

Use fictional examples. Keep live access codes, personal links, passwords, tokens, session material, database connections, private exports and identifying screenshots outside this repository. Keep deployment-specific recovery procedures and diagnostic evidence in access-controlled operational records.

Report suspected vulnerabilities privately to the installation's maintainer. Public issues should contain only a reviewed, non-identifying description.

## Limits

This is a review of current documentation, not an application penetration test or a review of Git history, deployed configuration, dependencies or external copies. Removing text from the current version does not remove it from earlier commits. If a real credential is found in any published version, the maintainer must revoke or rotate it; deleting its mention does not invalidate it.

Documentation edits do not change authentication, permissions or other application protections. Those controls must remain effective independently of which implementation details are public.
