# Security Review: Atsea111/Mihomo-Hub

## Scope

Repository-wide source review of the Cloudflare Worker, React dashboard, D1 migrations, Mihomo template generator, deployment configuration, tests, and public documentation.

- Scan mode: repository
- Target kind: git_worktree
- Target ID: target_sha256_5eedcc9361a8bddd24d2e1687f46532038043e893f3aaabe7324350aa23708a6
- Revision: cba03bd7f4379cd52bcc14a8cfd93ba420bf61e9
- Snapshot digest: codex-security-snapshot/v1:sha256:76e348d4705129f06a5311a4f5a4056508600fb1480feda8d57212e6f34c9d02
- Inventory strategy: repository
- Included paths: .
- Excluded paths: .git/, .dev.vars, .wrangler/, dist/, node_modules/
- Runtime or test status: 28 Vitest tests passed; TypeScript and Vite production build passed; npm production audit reported zero vulnerabilities; fresh local D1 migrations and end-to-end HTTP checks passed; Wrangler deployment dry-run passed with all bindings and Cron; all 33 pinned rule-provider URLs were reachable.
- Artifacts reviewed: worker and shared TypeScript source, React client source and styles, D1 migrations and repository queries, Mihomo YAML template and generator, Wrangler and deployment scripts, tests, package lock, and public documentation
- Scan context: Internet-exposed single-administrator Cloudflare Worker that stores private upstream subscription credentials and serves capability-protected generated Mihomo YAML.

> Post-review product decision: the current working tree permits editable 5–32 character public slugs when Token protection is disabled and accepts Tokens of any content with a 10-character minimum. These later policy changes are not covered by the zero-finding result recorded for the snapshot above; the UI explicitly warns that a tokenless link is public.

Limitations and exclusions:
- No live penetration test was performed against the user's deployed Cloudflare account.
- Query-string Token support remains as a documented compatibility mode for URL-only subscription clients; complete URLs must be handled as passwords.
- Excluded .dev.vars: Ignored local secret file; its values were neither required nor read. Public .dev.vars.example was reviewed.
- Excluded .wrangler/ and dist/: Generated local database state and build output; source configuration and deployment dry-run outputs were reviewed instead.
- Excluded node_modules/ and .git/: Generated dependency checkout and VCS metadata; package manifests, lockfile, and npm audit results were reviewed.

### Scan Summary

| Field | Value |
| --- | --- |
| Reportable findings | 0 |
| Severity mix | none |
| Confidence mix | none |
| Coverage | complete |
| Validation mode | Prompt-only Codex Security standard repository scan with three independent full-source review passes, source-to-sink validation, remediation, and clean rescan. |

Canonical artifacts: `scan-manifest.json`, `findings.json`, and `coverage.json`. This report is a deterministic projection of those files.

## Threat Model

Untrusted Internet clients can reach the home page, login endpoint, and published YAML routes; an authenticated local administrator can manage encrypted subscriptions and settings. Security depends on strong Worker secrets, D1 isolation, Cloudflare edge controls, and careful capability handling.

### Assets

- administrator password and revocable sessions
- APP_SECRET and encrypted D1 records
- upstream subscription URLs and credentials
- published YAML and link Tokens
- profile integrity and analytics availability

### Trust Boundaries

- Internet client to Cloudflare Worker
- React management UI to authenticated Worker APIs
- Worker to D1 and static asset bindings
- generated Mihomo configuration to pinned third-party rule providers

### Attacker Capabilities

- send arbitrary unauthenticated HTTP requests from one or many sources
- guess public slugs and Tokens
- supply hostile form data after obtaining an administrator session
- observe URLs stored by systems outside this repository

### Security Objectives

- prevent authentication bypass and attacker-controlled administrator lockout
- keep subscription URLs and generated YAML confidential
- prevent cross-profile authorization and injection vulnerabilities
- bound public and authentication resource consumption
- ensure legacy weak credentials fail closed after migration

### Assumptions

- production uses HTTPS and leaves ALLOW_INSECURE_LAN_DEV false
- ADMIN_PASSWORD and APP_SECRET satisfy documented generation and storage guidance
- Cloudflare D1 and Rate Limiting bindings are configured from wrangler.jsonc
- operators treat copied query-Token URLs as sensitive credentials

## Findings

### No findings

No reportable findings survived the canonical discovery, validation, and reportability gates.

## Reviewed Surfaces

| Surface | Risk Area | Outcome | Notes |
| --- | --- | --- | --- |
| Authentication, sessions, CSRF, and HTTPS | management plane | No issue found | Reviewed password policy, bounded login parsing, layered rate limits, D1 retention cleanup, signed server-side sessions, revocation, origin controls, and HTTPS enforcement. |
| Authorization, profile ownership, and D1 queries | data isolation | No issue found | Reviewed all management guards, owner-bound repository operations, parameter binding, settings persistence, and legacy credential-version gates. |
| Public slugs, Tokens, expiration, and rate limits | public data exposure | No issue found | Reviewed Token and tokenless credential policy, CSPRNG generation, reserved paths, public response behavior, expiry, independent budgets, and analytics sampling. |
| Cryptography, secrets, and sensitive storage | confidentiality | No issue found | Reviewed AES-GCM envelopes, random IVs, purpose-separated HMACs, secret configuration, ignored local state, response cache controls, and error handling. |
| YAML generation, templates, rules, and upstream providers | configuration integrity | No issue found | Reviewed schema validation, YAML escaping and reparsing, HTTPS subscriptions, custom rules, listener defaults, and 33 immutable commit-pinned rule-provider URLs. |
| React UI, Token presentation, and navigation | browser security | No issue found | Reviewed React rendering sinks, API client headers, masked Token display, random slug flows, fixed project links, and settings state. |
| Cloudflare deployment, bindings, migrations, and dependencies | operational security | No issue found | Reviewed Wrangler bindings, D1 migration order, Cron trigger, observability settings, build-time D1 injection, Git exclusions, lockfile, and dependency audit. |
