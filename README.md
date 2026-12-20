# FlagGuard

**FlagGuard rolls out features gradually and automatically switches users back to a fallback when a new release causes errors or slowdowns.**

The ShopFlow demo lets you release a new checkout to a subset of users, simulate a bad deployment, and inspect why FlagGuard stopped the rollout. You can then restore traffic in stages and review the incident in the audit timeline.

[Setup](#local-installation-and-setup) · [Run locally](#run-the-application) · [Screenshots](#product-walkthrough) · [Features](#key-features) · [Architecture](#system-architecture) · [Technologies](#technology-stack) · [Code0 experience](#ai-development-experience-with-code0)

![Node.js](https://img.shields.io/badge/Node.js-22.13%2B%20%7C%2024%2B-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=111827)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose%209-47A248?logo=mongodb&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-4-6E9F18?logo=vitest&logoColor=white)

![FlagGuard Control Overview displaying ShopFlow Storefront flag states, emergency mode control, workspace totals, error deltas, and rollout progress bars](docs/screenshots/01-overview.png)

*Control overview running against the ShopFlow Storefront demo workspace with live `ACTIVE`, `TRIPPED`, `CANARY`, and `OFF` flags.*

---

## Problem Statement

Shipping directly behind static environment variables or basic on/off toggles leaves production exposed to four common failure modes:

1. **Slow rollbacks:** Reverting, rebuilding, and redeploying takes minutes while broken code continues serving users.
2. **Passive flags:** Basic toggles wait for humans to notice spikes, diagnose them, and flip switches manually.
3. **False rollbacks during shared outages:** Naive error-rate thresholds kill innocent feature flags when a shared database or third-party provider degrades both old and new code paths equally.
4. **Unsafe recovery:** Re-enabling a tripped flag straight back to its full rollout immediately reproduces the outage.

## What Makes FlagGuard Different

| Concern | Basic Feature Toggle | FlagGuard |
| --- | --- | --- |
| Rollout consistency | Random or drifting cohort assignment | Deterministic SHA-256 bucketing salted per `flagKey:userId` |
| Failure detection | Manual monitoring and reaction | Variant-aware Control vs. Treatment error delta and p95 latency guardrails |
| Shared infrastructure outages | Often trips healthy features falsely | Detects correlated spikes and emits `SHARED_OUTAGE` without killing the flag |
| Shutdown safety | Leaves overrides or allows instant re-enable | `TRIPPED` bypasses allow lists and rules; requires acknowledgement before recovery |
| Recovery path | Binary off → full traffic | Strict staged canary (`5% → 25% → ACTIVE`) gated on fresh healthy windows |
| Post-incident context | Raw logs with manual correlation | Append-only audit timeline linking `AUTO_TRIPPED` events to preceding config changes |
| Explainability | Opaque boolean responses | Ordered step-by-step decision trace shared across GET, POST, and UI preview |

## Key Features

- **Deterministic Progressive Rollouts:** Consistent SHA-256 hashing (`0–99` buckets) keeps users in stable cohorts as rollouts expand and isolates bucket assignment per flag and per rule.
- **Explicit Overrides & Typed Targeting Rules:** Block lists override allow lists; ordered rules combine `AND` conditions (`eq`, `neq`, `in`, `not_in`, `contains`) over safe dot-separated attributes with optional rule-level rollouts.
- **Explainable Read-Only Debugger:** Preview any user context in the UI or via `GET`/`POST /api/evaluate` and inspect the exact variant, value, reason code, bucket, effective percentage, and ordered evaluation trace.
- **Automated Variant-Aware Guardrails:** Compares Treatment against Control error rates (using exact `BigInt` fraction subtraction) and p95 latency ratios to detect regressions while ignoring low-sample windows and shared outages.
- **Automatic Shutdown & Recovery Locking:** Three consecutive breaches in `ACTIVE`/`WARNING` (or a single breach during `CANARY`) trip the flag to its required fallback value without overwriting `savedRolloutPercent`.
- **Staged Canary Recovery:** Direct `TRIPPED → ACTIVE` transitions are blocked with HTTP `409`. Operators must acknowledge the trip, start at `5%`, collect fresh healthy evidence, advance to `25%`, collect fresh evidence, and promote to restore the saved rollout. Pausing through `OFF` keeps recovery locked via `runtime.recoveryPaused`.
- **Global Emergency Degrade Mode:** Atomically forces every `non-critical` flag (including allow-listed users) to fallback while leaving `critical` flags governed by their own guardrails.
- **Live Traffic Simulator:** Sends `normal`, `bad_deploy`, `shared_outage`, and `low_sample` batches through the real telemetry, guardrail, and audit pipeline with interactive Control vs. Treatment charts.
- **Correlated Audit Timeline & Incident Export:** Cursor-paginated, append-only history linking automatic trips and preceding configuration changes via deterministic `changeRef` hashes, with filtered Markdown and JSON exports that omit raw snapshots.

---

## Product Walkthrough

All screenshots below were captured from the live React + Express + MongoDB application running against the `ShopFlow Storefront` workspace using the workflow in [`checklist.md`](checklist.md).

### 1. Control Overview & Workspace Safety

Monitor emergency mode status, workspace totals across all states (including archived flags), search and filter flags by state, criticality, or staleness (30+ continuous days at 100% rollout), inspect latest error deltas in percentage points (`pp`), and trigger manual kills.

![Control overview showing ShopFlow totals, emergency mode toggle, filters, state badges, error deltas, and rollout progress bars](docs/screenshots/01-overview.png)

### 2. User Preview & Ordered Decision Trace

Test a flag evaluation without mutating state. The server executes the evaluation engine and returns the variant, value, reason code, hash bucket, effective rollout percentage, and step-by-step trace. Here, `regular` (`plan: pro`, `region: SG`) matches the ordered targeting rule on `new-checkout-flow` and receives `one-page-checkout`.

![Preview as User displaying inputs for user regular on pro plan in SG alongside the ordered RULE_MATCH decision trace](docs/screenshots/02-decision-trace.png)

### 3. Rollout, Overrides & Typed Targeting Rules

Adjust percentage rollouts, manage explicit allow/block user IDs (blocking always takes precedence over allowing), and build or reorder attribute-based targeting rules with typed JSON values. Configuration saves automatically flag `isConfigChange: true` for incident correlation.

![Targeting editor for new-checkout-flow showing the 40% rollout slider, allowed and blocked user ID lists, ordered rule conditions, actor, and save controls](docs/screenshots/03-targeting.png)

### 4. Automatic Regression Detection & Shutdown

Running three consecutive `bad_deploy` batches on `new-checkout-flow` drives the breach counter from `1/3` (`WARNING`) → `2/3` (`WARNING`) → `3/3` (`TRIPPED`). Control stays flat near baseline while Treatment errors spike above 8–11% and p95 latency jumps above 640 ms, tripping the flag into safe fallback automatically.

![Live traffic view showing three FEATURE_REGRESSION batches progressing WARNING to WARNING to TRIPPED alongside Control vs. Treatment error rate and p95 latency charts](docs/screenshots/04-auto-trip.png)

### 5. Staged Canary Recovery

After acknowledging the trip and starting canary recovery at `5%`, all treatment paths—including allow lists and matching rules—share a single cohort capped at `min(rolloutPercent, canaryStage)`. Once a fresh healthy window is recorded at `5%`, **Advance to 25%** unlocks. The **Last trip** card retains the triggering snapshot and preceding configuration change throughout recovery.

![Flag detail page for new-checkout-flow in CANARY at 5% with 1 healthy window recorded, enabled Advance to 25% button, guardrails, and correlated Last trip snapshot](docs/screenshots/05-canary.png)

### 6. Audit Timeline & Incident Correlation

Filter immutable events by exact `flagKey`, `action`, or `source`, inspect expandable `before`/`after`/metadata snapshots, and export filtered summaries to Markdown or JSON without raw snapshots. Both `AUTO_TRIPPED` and its preceding `UPDATED_CONFIG` event share the matching `Change reference` (`ec0995cf328e0a0d`), even across pagination boundaries.

![Audit timeline filtered to new-checkout-flow showing correlated UPDATED_CONFIG and AUTO_TRIPPED banners sharing a change reference alongside canary start and promotion events](docs/screenshots/06-audit.png)

### 7. Shared Outage Protection (No False Rollback)

When an upstream dependency fails, both Control (`19.512%`, `1,032 ms`) and Treatment (`17.073%`, `1,010 ms`) spike together. FlagGuard classifies the window as `SHARED_OUTAGE`, preserves the `0/3` breach count, and keeps `new-checkout-flow` in `ACTIVE` instead of blaming the release.

![Live traffic view showing a SHARED_OUTAGE verdict with both Control and Treatment spiking together while the breach counter stays 0 of 3 and the flag remains ACTIVE](docs/screenshots/07-shared-outage.png)

### 8. Responsive Mobile Layout

Control Overview adapts to narrow screens (`390 × 844`) with wrapped navigation, stacked workspace totals, accessible filter controls, and unclipped flag rows.

<p align="center">
  <img src="docs/screenshots/08-mobile.png" alt="FlagGuard Control overview rendered cleanly at a 390 by 844 mobile viewport with stacked totals, filters, and flag cards" width="320" />
</p>

---

## System Architecture

FlagGuard isolates all evaluation, guardrail, lifecycle, correlation, and simulation logic inside `server/src/domain/` with zero Express or Mongoose dependencies. Services orchestrate persistence and commit optimistic-concurrency-checked flag updates alongside queued `pendingAudit` / `pendingWindow` records that retry automatically on startup.

```mermaid
flowchart LR
    subgraph Clients["Clients"]
        UI["React Control Plane UI (Vite)"]
        EXT["External Client / curl"]
    end

    subgraph API["Express 5 API Layer"]
        MW["Helmet, CORS, Zod Validation & Workspace Gate"]
        R_WS["/api/workspace"]
        R_FL["/api/flags"]
        R_EV["/api/evaluate"]
        R_TM["/api/telemetry"]
        R_SM["/api/simulator"]
        R_AU["/api/audit"]
    end

    subgraph Services["Application Services"]
        SVC["workspaceService · flagService · evaluationService · telemetryService · simulatorService · auditService"]
    end

    subgraph Domain["Pure Domain Engines (No DB/HTTP)"]
        D_EV["evaluateFlag.js · bucket.js · rules.js"]
        D_GR["guardrail.js"]
        D_LC["lifecycle.js"]
        D_CR["correlation.js"]
        D_SM["simulator.js"]
    end

    subgraph DB["MongoDB (Mongoose 9)"]
        C_WS[("workspaces")]
        C_FL[("flags")]
        C_MW[("metric_windows")]
        C_AU[("audit_logs")]
    end

    UI --> MW
    EXT --> MW
    MW --> R_WS & R_FL & R_EV & R_TM & R_SM & R_AU
    R_WS & R_FL & R_EV & R_TM & R_SM & R_AU --> SVC
    SVC --> D_EV & D_GR & D_LC & D_CR & D_SM
    SVC --> C_WS & C_FL & C_MW & C_AU
```

## Feature Flag Evaluation Flow

Both `GET /api/evaluate` and `POST /api/evaluate` execute the same pure `evaluateFlag()` pipeline. The React preview renders the server's exact decision and trace without recalculating them client-side.

```mermaid
flowchart TD
    START(["Evaluate (flag, context, workspace)"]) --> EM{"Emergency mode ON and flag is non-critical?"}
    EM -- Yes --> FB_EM["fallback · EMERGENCY_DEGRADE_MODE"]
    EM -- No --> ST{"Flag lifecycle state"}

    ST -- DRAFT --> CT_DR["control · FLAG_IN_DRAFT"]
    ST -- "OFF / ARCHIVED" --> FB_OF["fallback · FLAG_DISABLED"]
    ST -- TRIPPED --> FB_TR["fallback · FLAG_TRIPPED_SAFE_MODE"]
    ST -- "ACTIVE / WARNING / CANARY" --> UID{"Valid non-empty userId?"}

    UID -- No --> FB_MI["fallback · MISSING_USER_CONTEXT"]
    UID -- Yes --> BLK{"userId in blockUserIds?"}
    BLK -- Yes --> CT_BL["control · OVERRIDE_BLOCKED"]
    BLK -- No --> ALW{"userId in allowUserIds?"}
    ALW -- Yes --> CAP_A["Check canary cohort cap"]
    ALW -- No --> RUL{"First matching rule (AND conditions)?"}

    RUL -- Yes --> RB{"Rule rolloutPercent < 100?"}
    RB -- "bucket >= rule %" --> CT_RR["control · RULE_ROLLOUT_CONTROL"]
    RB -- "100% or bucket < rule %" --> CAP_R["Check canary cohort cap"]

    RUL -- No --> PCT["Hash bucket = SHA-256(flagKey:userId) % 100"]
    PCT --> EFF["effective = CANARY ? min(rollout, canaryStage) : rollout"]
    EFF --> CMP{"bucket < effective?"}
    CMP -- Yes --> TR_P["treatment · PERCENTAGE_ROLLOUT_MATCH"]
    CMP -- No --> CT_P["control · PERCENTAGE_ROLLOUT_CONTROL"]

    CAP_A --> CN{"CANARY and variant is treatment?"}
    CAP_R --> CN
    CN -- "Yes, cohort >= min(rollout, stage)" --> CT_CC["control · CANARY_CAP"]
    CN -- "No or cohort < cap" --> RET["Return selected variant & reason"]
```

## Automated Guardrail Mechanism

Every window submitted to `POST /api/telemetry/window` or generated by `POST /api/simulator/:flagKey/run` runs through `evaluateGuardrail(flag, controlStats, treatmentStats)`. Checks execute in strict order so noisy windows and shared outages never trigger false rollbacks:

1. **Exact error delta calculation:** Computes `treatmentErrorRate - controlErrorRate` using `BigInt` cross-multiplication before floating-point conversion so exact boundary values (e.g., `7% - 3% = 4 pp`) stay exact.
2. **Minimum sample guard:** If `min(control.requests, treatment.requests) < minSamplesPerVariant` (default `10`), returns `INSUFFICIENT_DATA` and leaves `consecutiveBreaches` unchanged.
3. **Shared outage check (runs before regression):** If both Control and Treatment error rates are `>= sharedOutageErrorPercent` (default `10%`) and `|errorDeltaPercent| < maxErrorDeltaPercent` (default `4 pp`), returns `SHARED_OUTAGE`, sets `sharedOutageDetected = true`, and leaves the flag serving with its breach count intact.
4. **Feature regression check:** Triggers if `errorDeltaPercent > maxErrorDeltaPercent` (`ERROR_DELTA_EXCEEDED`) **or** `treatment.p95LatencyMs > control.p95LatencyMs * maxLatencyRatio + latencyOffsetMs` (`LATENCY_EXCEEDED`, defaults `2×` and `250 ms`). Equality at either threshold does not breach.
   - In `ACTIVE` or `WARNING`: increments `consecutiveBreaches` (moving `ACTIVE → WARNING` until reaching `consecutiveBreachesToTrip`, default `3`, which trips the flag).
   - In `CANARY`: immediately sets breach count to the required threshold and re-trips to `TRIPPED`.
5. **Baseline anomaly check:** If Control is `>= sharedOutageErrorPercent` and `errorDeltaPercent < -maxErrorDeltaPercent` (Control failing worse than Treatment), returns `BASELINE_ANOMALY` without tripping healthy Treatment.
6. **Healthy window:** Resets `consecutiveBreaches` to `0`, clears `sharedOutageDetected`, returns `WARNING → ACTIVE`, and increments `runtime.canaryHealthyWindows` when in `CANARY`.

> During `TRIPPED` and `CANARY` (and while paused in `OFF`), `rolloutPercent` is locked and `savedRolloutPercent` is preserved. Telemetry windows must start at or after `lastWindowEnd` and—during recovery—at or after `canaryStageStartedAt` (stale or overlapping windows return HTTP `409`).

## Canary Recovery Lifecycle

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> ACTIVE : Enable
    DRAFT --> OFF : Disable
    DRAFT --> ARCHIVED : Archive

    ACTIVE --> WARNING : First regression
    WARNING --> ACTIVE : Healthy window
    ACTIVE --> TRIPPED : Manual kill
    WARNING --> TRIPPED : Consecutive breaches reached or manual kill
    ACTIVE --> OFF : Disable
    WARNING --> OFF : Disable
    ACTIVE --> ARCHIVED : Archive

    TRIPPED --> CANARY : Acknowledge trip and start at 5%
    TRIPPED --> OFF : Pause recovery (sets recoveryPaused)
    TRIPPED --> ARCHIVED : Archive

    state CANARY {
        [*] --> Stage5 : canaryStage 5%
        Stage5 --> Stage25 : 1+ healthy window
    }

    CANARY --> ACTIVE : From 25% with 1+ healthy window (restores saved rollout)
    CANARY --> TRIPPED : Single regression or manual kill
    CANARY --> OFF : Pause recovery (sets recoveryPaused)

    OFF --> ACTIVE : Enable (blocked when recoveryPaused)
    OFF --> DRAFT : Return to draft (blocked when recoveryPaused)
    OFF --> CANARY : If recoveryPaused, acknowledge and restart at 5%
    OFF --> ARCHIVED : Archive

    ARCHIVED --> [*]
```

Direct `TRIPPED → ACTIVE` transitions, skipping `25%`, promoting without fresh healthy evidence, or editing rollout while locked all return HTTP `409`. Note that editing a flag's configuration during `CANARY` resets `canaryHealthyWindows` to `0` and refreshes `canaryStageStartedAt`.

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| **Runtime & Modules** | Node.js `22.13+` or `24+`, JavaScript ES modules (`"type": "module"`), npm workspaces |
| **Backend** | Express `^5.3.0`, Mongoose `^9.13.6`, Zod `^4.6.7`, Helmet `^9.0.0`, CORS `^2.8.6`, built-in `node:crypto` |
| **Database** | MongoDB (local instance or Atlas; isolated `flagguard_test` database for integration tests) |
| **Frontend** | React `^19.3.1`, React Router `^7.18.8`, Vite `^8.4.4`, Tailwind CSS `^4.3.5`, Recharts `^3.11.3`, Lucide React `^1.94.0` |
| **Typography** | `@fontsource-variable/manrope`, `@fontsource/ibm-plex-mono` |
| **Testing & Tooling** | Vitest `^4.1.12`, Supertest `^7.3.2`, React Testing Library `^16.3.3`, `@testing-library/user-event` `^14.6.15`, `@testing-library/jest-dom` `^8.0.0`, `jsdom` `^31.3.0`, `concurrently` `^9.2.5` |

## Project Structure

```text
flagguard/
├── docs/screenshots/              # Captured UI walkthrough PNGs for this README
├── scripts/                       # Headless browser preview parity check (verifyPreview.js)
├── server/
│   ├── .env.example               # Sanitized backend env template
│   ├── package.json
│   ├── src/
│   │   ├── app.js                 # Express app factory (exported for Supertest)
│   │   ├── index.js               # Startup sequence, seed check, audit retry, HTTP server
│   │   ├── config/                # db.js (Mongoose) and env.js (Zod config validation)
│   │   ├── domain/                # Pure logic: bucket, rules, evaluateFlag, guardrail, lifecycle, correlation, simulator
│   │   ├── middleware/            # validation.js, workspaceAccess.js, errorHandler.js
│   │   ├── models/                # Workspace, Flag, MetricWindow, AuditLog
│   │   ├── routes/                # workspace, flag, evaluate, telemetry, simulator, audit
│   │   ├── seed/                  # demo.js (idempotent seed) and demoHistory.js (demo reset)
│   │   └── services/              # Orchestration, optimistic concurrency, audit outbox retries
│   └── tests/
│       ├── unit/                  # Pure domain & service tests (16 files)
│       └── integration/           # Supertest API tests against flagguard_test (8 files)
├── client/
│   ├── .env.example               # Sanitized frontend env template
│   ├── package.json
│   └── src/
│       ├── App.jsx                # Router shell and navigation
│       ├── api/client.js          # Centralized fetch wrapper
│       ├── components/            # Editors, RuleBuilder, TraceViewer, TrafficCharts, IncidentExport, modals (+ tests)
│       └── pages/                 # Simulator, ControlOverview, FlagDetail, LiveTraffic, AuditTimeline (+ tests)
├── FLAGGUARD_BLUEPRINT.md         # Original product & technical blueprint
├── AGENTS.md                      # Repository conventions
├── checklist.md                   # Demo & README screenshot checklist
└── package.json                   # Root workspace scripts
```

---

## Local Installation and Setup

Prerequisites: **Node.js 22.13+ or 24+**, **npm**, and a running **MongoDB** instance.

```sh
git clone https://github.com/vedant7151/FlagGuard-Frigga-Labs.git
cd FlagGuard-Frigga-Labs
npm ci
```

For a fresh clone, copy the example settings from the repository root. Skip any file you have already configured.

```powershell
Copy-Item server/.env.example server/.env
Copy-Item client/.env.example client/.env
```

On macOS or Linux, use `cp` in place of `Copy-Item`. The defaults use MongoDB at `mongodb://127.0.0.1:27017/flagguard`. For a different database, set `MONGODB_URI` in `server/.env` before seeding. Keep credentials out of Git.

## Run the Application

Start MongoDB, then run both commands from the repository root. The first loads the ShopFlow demo flags. The second starts Express and Vite together.

```sh
npm run seed
npm run dev
```

Open [Preview as User](http://localhost:5173/simulator), select `new-checkout-flow`, and enter user ID `regular`, plan `pro`, and region `SG`. Click **Run preview** to see the selected variant and the steps behind the decision. Press **Ctrl+C** in the terminal to stop both servers.

| Service | Default URL |
| --- | --- |
| React UI (redirects `/` → `/simulator`) | `http://localhost:5173` |
| Control Overview | `http://localhost:5173/overview` |
| Live Traffic Simulator | `http://localhost:5173/traffic` |
| Audit Timeline | `http://localhost:5173/audit` |
| Express API Health | `http://127.0.0.1:5000/api/health` |

**Disposable Demo Database (PowerShell):** To run against a clean local database without touching an existing `server/.env` connection string, override `MONGODB_URI` for the current shell session before seeding and starting:

```powershell
$env:MONGODB_URI = "mongodb://127.0.0.1:27017/flagguard_demo"
npm run seed
npm run dev
```

> **Note:** Startup auto-seeds an empty workspace unless `AUTO_SEED_IF_EMPTY=false`. `npm run seed` inserts missing demo records without overwriting edits. To also populate the baseline telemetry windows and seeded trip correlation history, use **Reset demo** in the UI (or `POST /api/workspace/reset`) inside a disposable workspace.

### Optional: Verify Preview as User

With the original ShopFlow records in local MongoDB (`127.0.0.1:27017/flagguard`), run:

```sh
npm run verify:preview
```

This builds the client, starts a temporary loopback server, opens an isolated headless Edge or Chrome instance (override with `PREVIEW_BROWSER`), and compares rendered Preview as User decisions and traces against GET and POST across a full server restart. It writes `client/dist/preview-check/preview.png`.

## Environment Variables

Copy `server/.env.example` to `server/.env` and `client/.env.example` to `client/.env` when overriding defaults. Keep credentials strictly in local `.env` files (ignored by Git).

### Server (`server/.env.example`)

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `5000` | HTTP port bound on `127.0.0.1` |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/flagguard` | MongoDB connection string |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Allowed browser origin for CORS |
| `AUTO_SEED_IF_EMPTY` | `true` | Inserts ShopFlow demo records on startup when collections are empty |
| `NODE_ENV` | `development` | `development`, `test`, or `production` (`production` disables demo reset) |

### Client (`client/.env.example`)

| Variable | Default | Description |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `http://localhost:5000/api` | Public API base URL including `/api` |

---

## API Documentation and Examples

All endpoints return JSON. Validation errors return `400`, missing resources `404`, duplicate keys / illegal transitions / window conflicts `409`, production reset `403`, and interrupted resets `503`. Request bodies are strictly validated with Zod; unsafe nested attribute paths (`__proto__`, `prototype`, `constructor`, or `$`-prefixed keys) are rejected.

### Endpoints

| Group | Method | Endpoint | Purpose |
| --- | --- | --- | --- |
| Health | `GET` | `/api/health` | API and MongoDB readiness check |
| Workspace | `GET` | `/api/workspace` | Workspace config, emergency mode, and state/criticality totals |
| Workspace | `PATCH` | `/api/workspace/emergency` | Enable or disable global emergency degrade mode |
| Workspace | `POST` | `/api/workspace/reset` | Restore seeded ShopFlow flags and history (`confirm: "RESET_SHOPFLOW"`; disabled in production) |
| Flags | `GET` | `/api/flags` | List flags (optional: `state`, `criticality`, `stale`, `view=overview`) |
| Flags | `GET` | `/api/flags/:key` | Full flag detail, `lastTripSnapshot`, and up to 10 recent windows |
| Flags | `POST` | `/api/flags` | Create a `DRAFT` flag (`201 Created`) |
| Flags | `PATCH` | `/api/flags/:key` | Update config, rollout, overrides, rules, or guardrails (`isConfigChange: true`) |
| Flags | `POST` | `/api/flags/:key/transition` | Execute validated lifecycle state transition |
| Flags | `DELETE` | `/api/flags/:key` | Soft-delete by transitioning to `ARCHIVED` |
| Evaluation | `GET` / `POST` | `/api/evaluate` | Evaluate a flag for a user context and return variant, value, bucket, and trace |
| Telemetry | `POST` | `/api/telemetry/window` | Ingest one Control vs. Treatment window and run guardrail evaluation (`201 Created`) |
| Telemetry | `GET` | `/api/telemetry/:flagKey` | Fetch recent metric windows (`limit` default `10`, max `100`) |
| Simulator | `POST` | `/api/simulator/:flagKey/run` | Run `1–5` batches of `normal`, `bad_deploy`, `shared_outage`, or `low_sample` |
| Audit | `GET` | `/api/audit` | Query append-only logs (`flagKey`, `action`, `source`, `limit` `1–100`, cursor `before`) |

### Evaluation Parity (`GET` vs. `POST`)

```sh
curl "http://127.0.0.1:5000/api/evaluate?flag=new-checkout-flow&userId=regular&plan=pro&region=SG"

curl -H "Content-Type: application/json" \
  -d '{"flagKey":"new-checkout-flow","context":{"userId":"regular","plan":"pro","region":"SG"}}' \
  http://127.0.0.1:5000/api/evaluate
```

### Flag Lifecycle & Staged Canary Recovery

```sh
api=http://127.0.0.1:5000/api
flag="$api/flags/cart-demo"

# Create, enable, and set rollout
curl -H "Content-Type: application/json" \
  -d '{"key":"cart-demo","name":"Cart demo","controlValue":"old","treatmentValue":"new","fallbackValue":"safe","actor":"dev"}' \
  "$api/flags"
curl -H "Content-Type: application/json" \
  -d '{"targetState":"ACTIVE","actor":"dev","reason":"Start trial"}' \
  "$flag/transition"
curl -X PATCH -H "Content-Type: application/json" \
  -d '{"rolloutPercent":100,"actor":"dev"}' \
  "$flag"

# After a trip: acknowledge and recover via 5% -> healthy window -> 25% -> healthy window -> ACTIVE
curl -H "Content-Type: application/json" \
  -d '{"targetState":"CANARY","canaryStage":5,"acknowledgeTrip":true,"actor":"dev","reason":"Investigated trip"}' \
  "$flag/transition"
curl -H "Content-Type: application/json" \
  -d '{"targetState":"CANARY","canaryStage":25,"actor":"dev","reason":"Healthy at 5%"}' \
  "$flag/transition"
curl -H "Content-Type: application/json" \
  -d '{"targetState":"ACTIVE","actor":"dev","reason":"Healthy at 25%"}' \
  "$flag/transition"

# Archive (preserves audit history and reserves the key)
curl -X DELETE -H "Content-Type: application/json" -d '{"actor":"dev"}' "$flag"
```

### Submit Telemetry & Run Simulator (PowerShell)

```powershell
$api = "http://127.0.0.1:5000/api"
$end = [DateTime]::UtcNow

# Send one regression window to an ACTIVE flag
$body = @{
  flagKey = "cart-demo"
  windowStart = $end.AddSeconds(-10).ToString("o")
  windowEnd = $end.ToString("o")
  control = @{ requests = 100; errors = 1; p95LatencyMs = 100 }
  treatment = @{ requests = 100; errors = 9; p95LatencyMs = 150 }
} | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "$api/telemetry/window" -ContentType "application/json" -Body $body

# Trigger 3 bad_deploy batches through the real guardrail pipeline
$run = Invoke-RestMethod -Method Post -Uri "$api/simulator/new-checkout-flow/run" `
  -ContentType "application/json" `
  -Body '{"scenario":"bad_deploy","batches":3}'
$run.results | Select-Object verdict, state

# Paginate filtered audit history
$url = "$api/audit?flagKey=new-checkout-flow&limit=5"
$page = Invoke-RestMethod $url
while ($page.nextBefore) {
  $page = Invoke-RestMethod "$url&before=$($page.nextBefore)"
}
```

### Emergency Mode & Demo Reset (PowerShell)

```powershell
$api = "http://127.0.0.1:5000/api"
Invoke-RestMethod "$api/workspace"
Invoke-RestMethod -Method Patch -Uri "$api/workspace/emergency" -ContentType "application/json" `
  -Body '{"enabled":true,"actor":"dev","reason":"ShopFlow drill"}'
Invoke-RestMethod -Method Patch -Uri "$api/workspace/emergency" -ContentType "application/json" `
  -Body '{"enabled":false,"actor":"dev","reason":"Drill complete"}'
Invoke-RestMethod -Method Post -Uri "$api/workspace/reset" -ContentType "application/json" `
  -Body '{"actor":"dev","confirm":"RESET_SHOPFLOW"}'
```

---

## Testing and Verification

Integration tests run sequentially (`--no-file-parallelism`) and restrict database cleanup exclusively to the local `flagguard_test` database. Run the checks from the repository root:

| Step | Command | Purpose |
| --- | --- | --- |
| 1 | `npm test -w client` | React Testing Library UI workflows with mocked HTTP requests |
| 2 | `npm run build` | Production Vite build for the client |
| 3 | `npm test -w server -- tests/unit` | Pure domain and service unit tests |
| 4 | `npm test -w server -- tests/integration/flags.test.js` | Flag management and overview query tests against `flagguard_test` |
| 5 | `npm test -w server -- tests/integration/audit.test.js` | Audit filters, cursor pagination, and correlation tests |
| 6 | `npm test -w server` | Complete backend unit + integration suite against `flagguard_test` |

Last verified locally on **2026-12-20**: **283 tests passing** (`201` server tests across `24` files + `82` client tests across `17` files) and production Vite build passing.

---

## Demonstration Scenarios

The seeded `ShopFlow Storefront` workspace provides four flags covering every major lifecycle state:

| Flag Key | Initial State | Rollout | Criticality | Safe Fallback |
| --- | --- | --- | --- | --- |
| `new-checkout-flow` | `ACTIVE` | `40%` | `critical` | `legacy-checkout` |
| `ai-recommendations` | `TRIPPED` | `50%` (locked) | `non-critical` | `popular-items-list` |
| `smart-search` | `CANARY` | `5%` (capped) | `non-critical` | `basic-keyword-search` |
| `express-refunds` | `OFF` | `0%` | `non-critical` | `manual-ticket-queue` |

Quick preview checks on the original seed data (in **Preview as User**, leave other fields empty unless noted):

| Flag | Context | Expected Result |
| --- | --- | --- |
| `new-checkout-flow` | `userId: qa_user_1` | `treatment` (`OVERRIDE_ALLOWED`) |
| `new-checkout-flow` | `userId: vip_hold_9` | `control` (`OVERRIDE_BLOCKED`) |
| `new-checkout-flow` | `userId: regular`, `plan: pro`, `region: SG` | `treatment` (`RULE_MATCH`) |
| `ai-recommendations` | `userId: qa_user_1` | `fallback` (`FLAG_TRIPPED_SAFE_MODE`) |
| `new-checkout-flow` | blank `userId` | `fallback` (`MISSING_USER_CONTEXT`) |

End-to-end reliability walkthrough (matching [`checklist.md`](checklist.md)):
1. Inspect `Control overview`, then preview `new-checkout-flow` for `regular` (`pro`, `SG`).
2. Add `demo_reviewer` to **Allowed user IDs** and save to create a preceding configuration change.
3. In **Live traffic**, run `normal` (3 batches) followed by `bad_deploy` (3 batches) to observe `WARNING → WARNING → TRIPPED`.
4. Start canary recovery at `5%`, run `normal` (1 batch), advance to `25%`, run `normal` (1 batch), and promote back to `ACTIVE` (`40%`).
5. Inspect the correlated `UPDATED_CONFIG` and `AUTO_TRIPPED` entries in **Audit timeline**.
6. Run `shared_outage` (1 batch) and verify the flag remains `ACTIVE` with breaches unchanged.

---

## Current Limitations and Future Improvements

### Current Limitations
- Single workspace with no authentication, SSO, or role-based access control; keep this API local and unauthenticated.
- Actor names are self-reported strings recorded directly in audit logs.
- Telemetry comes from REST submissions and the built-in simulator rather than live APM streaming connectors.
- Multi-collection demo resets on standalone MongoDB use a `resetPending` lock rather than multi-document transactions; an interrupted reset returns HTTP `503` until retried successfully.
- Older `OFF` flag records created before the recovery-pause fix lack `runtime.recoveryPaused`; review their prior audit history before re-enabling them.
- Hosting the compiled client requires an `index.html` fallback for direct client-side routes.

### Future Improvements
- Multi-tenant workspaces with authentication, RBAC approval gates, and verified audit identities.
- Live observability ingestion adapters (OpenTelemetry, Prometheus, Datadog).
- Client SDKs with local evaluation caching and streaming updates.
- Alerting webhooks (Slack, PagerDuty) on `AUTO_TRIPPED`, `SHARED_OUTAGE_DETECTED`, and emergency mode transitions.
- Multi-environment promotion workflows (`dev` → `staging` → `prod`).

---

## AI Development Experience with Code0

I used Code0 to break the FlagGuard dashboard into smaller tasks and implement them one at a time. For each task, I paired the expected behavior with a failure case. For example, an incident export should include every matching page, but it also needs to stop if the API returns the same cursor twice.

The most useful part of this workflow was turning broad requirements into checks I could repeat. For targeting, saving a rule was only the first check. I also needed to know whether moving the rule preserved its ID and kept JSON values in their original types.

| Task | How I used Code0 | Independent check | Outcome |
| --- | --- | --- | --- |
| Targeting | Added rule ordering and typed JSON inputs | Client tests compared submitted rule IDs and mixed values and tried unsafe paths | Reordering preserved types and unsafe paths were rejected |
| Workspace recovery | Added confirmation and a reset path during interrupted reads | Mocked invalid confirmation, success and HTTP 403, 409 and 503 | Invalid confirmation sent no request and the UI surfaced server errors |
| Audit correlation | Added references to earlier changes | Server unit tests checked unrelated flags, missing evidence and later changes | Only eligible recorded changes were linked in the unit fixtures |
| Incident export | Added filtered downloads | Client tests simulated multiple pages, repeated cursors, cancellation and private snapshot fields | The export followed valid cursors and excluded raw snapshots |
