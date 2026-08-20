# Security Review: Atsea111/Mihomo-Hub working tree

## Scope

The scan reviewed the canonical include paths and exclusions listed below.

- Scan mode: repository
- Target kind: git_worktree
- Target ID: github.com/Atsea111/Mihomo-Hub
- Snapshot digest: codex-security-snapshot/v1:sha256:702b5f3bd6bda621a7d4c9694a85f6d0def34627542e5479db7b5a8225b4334e
- Inventory strategy: repository
- Included paths: .
- Excluded paths: .dev.vars, .git/, .wrangler/, OWNER_GUIDE.md, dist/, docs/SECURITY_AUDIT.md, node_modules/
- Runtime or test status: not recorded

Limitations and exclusions:
- Excluded .dev.vars: Local secret file; excluded to avoid reading or copying user credentials.
- Excluded node_modules/: Third-party installed dependencies; package metadata and lockfile were reviewed instead.
- Excluded dist/ and .wrangler/: Generated and local deployment artifacts; source configurations and upload paths were reviewed.
- Excluded .git/: Version-control metadata, not application source.
- Excluded OWNER_GUIDE.md: Ignored owner-only notes outside the public repository source inventory.
- Excluded docs/SECURITY_AUDIT.md: Derived scan report output, excluded to avoid a circular target digest.

### Scan Summary

| Field | Value |
| --- | --- |
| Reportable findings | 7 |
| Severity mix | medium: 4, low: 3 |
| Confidence mix | high: 6, medium: 1 |
| Coverage | complete |
| Validation mode | not recorded |

Canonical artifacts: `scan-manifest.json`, `findings.json`, and `coverage.json`. This report is a deterministic projection of those files.

## Threat Model

Mihomo Hub is an Internet-reachable single-administrator Worker. It stores encrypted subscription credentials in D1 and publishes generated YAML through optional Token-protected capability links.

### Assets

- ADMIN_PASSWORD and the administrator session cookie
- APP_SECRET and D1-encrypted subscription URLs, Tokens, and YAML snapshots
- Generated profile availability and analytics integrity

### Trust Boundaries

- Unauthenticated Internet clients to public Worker routes
- Authenticated browser to management APIs
- Worker runtime and Secrets to D1 bindings
- Generated YAML from the service to a Mihomo client and its local network

### Attacker Capabilities

- Send concurrent unauthenticated login and public-profile requests
- Know or guess a public profile slug and submit Token guesses
- Read public repository source and deployment instructions
- Reach a Mihomo client's listener when present on the same untrusted LAN

### Security Objectives

- Prevent password or signed-session authentication bypass
- Enforce owner-scoped management authorization and same-origin writes
- Protect stored and published subscription credentials
- Bound attacker-controlled database work and preserve service availability
- Generate client configurations with safe network defaults

### Assumptions

- Production traffic reaches the Worker through Cloudflare and CF-Connecting-IP is trusted
- Operators configure a private random APP_SECRET and a strong administrator password
- Cloudflare D1 and Worker Secret bindings are trusted platform services
- Repository templates are administrator-controlled

## Findings

| Finding | Severity | Confidence | Detailed write-up |
| --- | --- | --- | --- |
| [Concurrent login attempts bypass the configured attempt limit](#finding-1) | medium | high | inline below |
| [Generated Mihomo profiles expose an unauthenticated proxy listener to the LAN](#finding-2) | medium | high | inline below |
| [Public profile requests permit unbounded D1 write amplification](#finding-3) | medium | high | inline below |
| [Six-character profile Tokens can be brute-forced without throttling](#finding-4) | medium | high | inline below |
| [Administrator password configuration accepts trivially weak values](#finding-5) | low | high | inline below |
| [Authenticated profile APIs lack explicit no-store controls](#finding-6) | low | medium | inline below |
| [Expired login-attempt records are never removed](#finding-7) | low | high | inline below |

### Confidence Scale

| Label | Meaning |
| --- | --- |
| high | Direct evidence supports the finding with no material unresolved blocker. |
| medium | Evidence supports a plausible issue, but material runtime or reachability proof remains. |
| low | Evidence is incomplete and the item is retained only for explicit follow-up. |

<a id="finding-1"></a>

### [1] Concurrent login attempts bypass the configured attempt limit

| Field | Value |
| --- | --- |
| Severity | medium |
| Confidence | high |
| Confidence rationale | Three independent reviews traced the same separate SELECT and absolute-value UPSERT path, with no transaction or serialization primitive. |
| Category | authentication |
| CWE | CWE-362 |
| Affected lines | worker/index.ts:87-103, worker/lib/rate-limit.ts:18-50 |

#### Summary

Login admission and failure recording are separate operations, and the failure counter uses a non-atomic read-modify-write. Parallel requests can overwrite one another's increments and submit substantially more than five password guesses during a 15-minute window.

#### Root Cause

The block check, password verification, counter read, and counter write are independent awaited operations; the UPSERT replaces attempts with a stale application-computed value.

#### Validation

Validation outcomes are recorded below.

Validation method: Independent source review and source-to-sink concurrency analysis

- **Status:** validated

Assertions:
- Sequential failures are counted and eventually blocked.
- Concurrent failures can read the same previous count and persist the same next count.

Counterevidence and remaining uncertainty:
- Cloudflare provides a trusted CF-Connecting-IP in production, but that does not serialize requests.
- A strong administrator password reduces impact but does not restore the intended limit.

#### Dataflow

The canonical finding records the affected path at worker/index.ts:87-103, worker/lib/rate-limit.ts:18-50, but no expanded source-to-sink narrative was recorded.

#### Reachability

Reachability was not recorded beyond the canonical finding summary and affected locations.

#### Severity

**Medium** — The route is remotely reachable without authentication and the race weakens the primary online guessing control, although a successful compromise still requires guessing the administrator password.

Additional runtime or deployment evidence could raise or lower this severity.

#### Remediation

Atomically reserve and increment an attempt before password verification. Prefer a Cloudflare rate-limiting binding or per-source Durable Object; otherwise use a single authoritative D1 operation and add a concurrent-request regression test.

<a id="finding-2"></a>

### [2] Generated Mihomo profiles expose an unauthenticated proxy listener to the LAN

| Field | Value |
| --- | --- |
| Severity | medium |
| Confidence | high |
| Confidence rationale | The active template explicitly sets allow-lan true and bind-address to all interfaces, and generation preserves those settings. |
| Category | unsafe-default |
| CWE | CWE-306 |
| Affected lines | templates/mihomo/config.yaml:62-64, worker/lib/generator.ts:125-130 |

#### Summary

The shipped template enables LAN access, binds the mixed proxy port to every interface, and does not configure proxy authentication. Generated profiles preserve these global fields, so an untrusted device on a reachable LAN can use the victim's proxy.

#### Validation

Validation outcomes are recorded below.

Validation method: Template and generator data-flow review

- **Status:** validated

Counterevidence and remaining uncertainty:
- LAN sharing may be intentional for trusted household devices.
- A correctly configured host firewall can reduce network reachability.

#### Dataflow

The canonical finding records the affected path at templates/mihomo/config.yaml:62-64, worker/lib/generator.ts:125-130, but no expanded source-to-sink narrative was recorded.

#### Reachability

Reachability was not recorded beyond the canonical finding summary and affected locations.

#### Severity

**Medium** — Impact includes unauthorized proxy use and bandwidth consumption; reachability depends on the client's network and host firewall.

Additional runtime or deployment evidence could raise or lower this severity.

#### Remediation

Default to allow-lan false and loopback binding. Make LAN sharing an explicit advanced option with a warning, restricted bind address, authentication, and firewall guidance.

<a id="finding-3"></a>

### [3] Public profile requests permit unbounded D1 write amplification

| Field | Value |
| --- | --- |
| Severity | medium |
| Confidence | high |
| Confidence rationale | All existing-profile outcomes call a method that performs one D1 INSERT/UPDATE per request, with no throttle, sampling, or buffering. |
| Category | availability |
| CWE | CWE-400 |
| Affected lines | worker/index.ts:196-225, worker/repositories/d1.ts:310-337 |

#### Summary

Every successful, expired, or wrong-Token request for an existing profile schedules a persistent D1 upsert. A client that knows an active slug can create an unbounded stream of writes, inflate analytics, and consume database resources also needed for authentication and management.

#### Validation

Validation outcomes are recorded below.

Validation method: Source review of all public profile outcomes and analytics persistence

- **Status:** validated

Counterevidence and remaining uncertainty:
- Unknown slugs do not write and write errors are caught in waitUntil.
- Daily row cardinality is bounded; the risk is write volume and counter integrity.

#### Dataflow

The canonical finding records the affected path at worker/index.ts:196-225, worker/repositories/d1.ts:310-337, but no expanded source-to-sink narrative was recorded.

#### Reachability

Reachability was not recorded beyond the canonical finding summary and affected locations.

#### Severity

**Medium** — The attack is remote and unauthenticated after learning a slug, but it primarily affects availability, quotas, and analytics integrity rather than directly disclosing data.

Additional runtime or deployment evidence could raise or lower this severity.

#### Remediation

Buffer, sample, or aggregate public counters outside the request path, rate-limit failure events per source and profile, and avoid one persistent D1 operation for every untrusted request.

<a id="finding-4"></a>

### [4] Six-character profile Tokens can be brute-forced without throttling

| Field | Value |
| --- | --- |
| Severity | medium |
| Confidence | high |
| Confidence rationale | Two independent reviews confirmed the six-character minimum and absence of any token-attempt admission control. |
| Category | authentication |
| CWE | CWE-307 |
| Affected lines | worker/lib/validation.ts:83-92, worker/index.ts:196-210 |

#### Summary

Token-protected links accept administrator-chosen Tokens as short as six characters. The public profile route verifies every guess but never delays or blocks a source or profile, so a weak Token can be exhaustively guessed online once its slug is known.

#### Validation

Validation outcomes are recorded below.

Validation method: Source-to-sink review of Token creation and verification

- **Status:** validated

Counterevidence and remaining uncertainty:
- The UI's default Token is 24 cryptographically random characters.
- HMAC verification is timing resistant and wrong Tokens return a generic 404.

#### Dataflow

The canonical finding records the affected path at worker/lib/validation.ts:83-92, worker/index.ts:196-210, but no expanded source-to-sink narrative was recorded.

#### Reachability

Reachability was not recorded beyond the canonical finding summary and affected locations.

#### Severity

**Medium** — A successful guess exposes generated YAML containing upstream subscription credentials; exploitation requires a known slug and an administrator-selected weak Token.

Additional runtime or deployment evidence could raise or lower this severity.

#### Remediation

Require a server-generated Token with at least 128 bits of entropy or enforce equivalent strength, and add atomic per-profile plus per-source attempt limits for rejected Token requests.

<a id="finding-5"></a>

### [5] Administrator password configuration accepts trivially weak values

| Field | Value |
| --- | --- |
| Severity | low |
| Confidence | high |
| Confidence rationale | The secret loader requires a nonempty password but applies no minimum length or placeholder rejection. |
| Category | authentication |
| CWE | CWE-521 |
| Affected lines | worker/lib/auth.ts:16-25, worker/index.ts:95-103 |

#### Summary

The sole administrator password is checked only for presence. A one-character or commonly guessed value is therefore a valid production configuration, and the concurrent limiter weakness increases the practical guessing rate.

#### Validation

Validation outcomes are recorded below.

Validation method: Source validation of secret checks and login schema

- **Status:** validated

Counterevidence and remaining uncertainty:
- Production documentation instructs operators to use Cloudflare Secrets and the checked-in example now leaves credentials empty.
- Password comparison uses a timing-resistant HMAC construction.

#### Dataflow

The canonical finding records the affected path at worker/lib/auth.ts:16-25, worker/index.ts:95-103, but no expanded source-to-sink narrative was recorded.

#### Reachability

Reachability was not recorded beyond the canonical finding summary and affected locations.

#### Severity

**Low** — Exploitation depends on an operator choosing a weak deployment secret; the repository no longer ships a usable example credential.

Additional runtime or deployment evidence could raise or lower this severity.

#### Remediation

Reject short and known-placeholder administrator passwords at startup, document a password-manager-generated passphrase, and fail closed before serving the login endpoint when the policy is not met.

<a id="finding-6"></a>

### [6] Authenticated profile APIs lack explicit no-store controls

| Field | Value |
| --- | --- |
| Severity | low |
| Confidence | medium |
| Confidence rationale | The sensitive plaintext response and missing directive are source-confirmed, while actual retention depends on client and infrastructure behavior. |
| Category | sensitive-data-exposure |
| CWE | CWE-524 |
| Affected lines | worker/index.ts:120-127, worker/repositories/d1.ts:50-124 |

#### Summary

Authenticated profile responses contain decrypted Tokens and subscription URLs but do not set Cache-Control: no-store. Sensitive values may remain in a browser cache after logout on a shared workstation or under unusual intermediary cache configuration.

#### Validation

Validation outcomes are recorded below.

Validation method: Response-header and data-flow source review

- **Status:** validated

Counterevidence and remaining uncertainty:
- No repository-defined CDN cache rule applies to these Worker API responses.
- The APIs require a valid HttpOnly SameSite=Strict administrator session.

#### Dataflow

The canonical finding records the affected path at worker/index.ts:120-127, worker/repositories/d1.ts:50-124, but no expanded source-to-sink narrative was recorded.

#### Reachability

Reachability was not recorded beyond the canonical finding summary and affected locations.

#### Severity

**Low** — The response requires an authenticated session and practical exposure depends on later local or cache access.

Additional runtime or deployment evidence could raise or lower this severity.

#### Remediation

Apply Cache-Control: no-store, private to all authenticated API responses that include profile, Token, subscription, analytics, or session-derived data; centralize the policy in authenticated middleware.

<a id="finding-7"></a>

### [7] Expired login-attempt records are never removed

| Field | Value |
| --- | --- |
| Severity | low |
| Confidence | high |
| Confidence rationale | Repository-wide review found no TTL, scheduled cleanup, or deletion path other than successful login. |
| Category | availability |
| CWE | CWE-400 |
| Affected lines | worker/lib/rate-limit.ts:28-55, migrations/0001_initial.sql:87-93 |

#### Summary

Each distinct source address that fails login creates persistent limiter state. Expired windows reset counts in place, and rows are deleted only after a successful login from the same source, allowing distributed failures to grow the table indefinitely.

#### Validation

Validation outcomes are recorded below.

Validation method: Repository-wide lifecycle review of login_attempts

- **Status:** validated

Counterevidence and remaining uncertainty:
- One address creates only one row and raw IP addresses are not stored.

#### Dataflow

The canonical finding records the affected path at worker/lib/rate-limit.ts:28-55, migrations/0001_initial.sql:87-93, but no expanded source-to-sink narrative was recorded.

#### Reachability

Reachability was not recorded beyond the canonical finding summary and affected locations.

#### Severity

**Low** — The impact is gradual storage and write consumption and requires many distinct source identities.

Additional runtime or deployment evidence could raise or lower this severity.

#### Remediation

Periodically delete records older than the enforcement window, or move the limiter to a TTL-capable edge service and monitor its storage and write rate.

## Reviewed Surfaces

| Surface | Risk Area | Outcome | Notes |
| --- | --- | --- | --- |
| Administrator authentication, sessions, and login throttling | not recorded | Reported | No additional canonical notes were recorded. |
| Management API authorization, owner isolation, and CSRF controls | not recorded | No issue found | No additional canonical notes were recorded. |
| Public profile slugs, Tokens, expiry checks, and analytics | not recorded | Reported | No additional canonical notes were recorded. |
| D1 queries, encrypted storage, key derivation, and data boundaries | not recorded | No issue found | No additional canonical notes were recorded. |
| Input validation, reserved routes, redirect handling, and generated YAML | not recorded | No issue found | No additional canonical notes were recorded. |
| Frontend rendering, URL construction, and browser request handling | not recorded | No issue found | No additional canonical notes were recorded. |
| Generated Mihomo listener and network defaults | not recorded | Reported | No additional canonical notes were recorded. |
| Persistent limiter lifecycle and authenticated response caching | not recorded | Reported | No additional canonical notes were recorded. |
| Dependencies, lockfile, build scripts, deploy configuration, and secret hygiene | not recorded | No issue found | No additional canonical notes were recorded. |
