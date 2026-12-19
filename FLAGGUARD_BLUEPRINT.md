# FlagGuard — Detailed Technical & Product Blueprint

> **Auto-Kill Feature Flags & Safe Production Rollout Control Plane**  
> *Stop a bleeding production release in seconds — without waiting for a rebuild or redeploy.*

---

## Table of Contents

1. [Project Overview & Core Thesis](#1-project-overview--core-thesis)
2. [Problem Statement & Design Principles](#2-problem-statement--design-principles)
3. [Tech Stack](#3-tech-stack)
4. [High-Level System Architecture](#4-high-level-system-architecture)
5. [Repository & Folder Structure](#5-repository--folder-structure)
6. [MongoDB Data Models & Indexes](#6-mongodb-data-models--indexes)
7. [Core Domain Engines (Pure Logic)](#7-core-domain-engines-pure-logic)
   - [7.1 Deterministic Hashing & 6-Step Evaluation Engine](#71-deterministic-hashing--6-step-evaluation-engine)
   - [7.2 Strict Flag Lifecycle State Machine](#72-strict-flag-lifecycle-state-machine)
   - [7.3 Variant-Aware Guardrail Evaluator](#73-variant-aware-guardrail-evaluator)
   - [7.4 Rollout Correlation Engine](#74-rollout-correlation-engine)
   - [7.5 Global Emergency Degrade Mode](#75-global-emergency-degrade-mode)
8. [REST API Specification](#8-rest-api-specification)
9. [Frontend Screens & UI Breakdown](#9-frontend-screens--ui-breakdown)
10. [Pre-Seeded Workspace & Live Simulator Design](#10-pre-seeded-workspace--live-simulator-design)
11. [Validation, Error Handling & Security Hygiene](#11-validation-error-handling--security-hygiene)
12. [Testing & Verification Strategy](#12-testing--verification-strategy)
13. [Environment Variables & Setup Guide](#13-environment-variables--setup-guide)
14. [Scope Boundaries (In Scope vs. Out of Scope)](#14-scope-boundaries-in-scope-vs-out-of-scope)
15. [Code0 Documentation Guide (Verification Checklist)](#15-code0-documentation-guide-verification-checklist)
16. [How FlagGuard Is Useful in the Real World](#16-how-flagguard-is-useful-in-the-real-world)

---

## 1. Project Overview & Core Thesis

**FlagGuard** is a full-stack progressive-delivery and production-safety control plane built with the **MERN stack**. It decouples *deploying code* from *releasing a feature to users*, and attaches automated runtime protection directly to every feature flag.

For each feature flag, FlagGuard provides:
- **Deterministic targeting & percentage rollouts** (consistent hashing so users never flicker as rollouts expand).
- **Explicit Safe Fallback contracts** (legacy path, cached response, disabled widget, or manual queue).
- **Variant-aware auto-kill guardrails** that compare **Control (old code)** vs. **Treatment (new code)** to catch real feature regressions *without* falsely rolling back flags during shared server/database outages.
- **A strict state machine** that blocks dangerous manual mistakes (like jumping straight from `TRIPPED` back to `100%`) and enforces staged canary recovery (`5% → 25% → Active`).
- **A Global Emergency Degrade Switch** that atomically flips non-critical flags to their safe fallbacks when infrastructure or third-party dependencies degrade.
- **An immutable audit & rollout correlation log** pairing every auto-trip with the exact configuration change that preceded the breach.
- **A built-in Live Traffic Simulator & external REST evaluation endpoint** so anyone can verify protection end-to-end in seconds with zero external cloud dependencies.

---

## 2. Problem Statement & Design Principles

### Why Standard Approaches Fall Short
1. **Redeploy rollbacks are too slow.** Reverting, rebuilding, and redeploying takes minutes while every second causes failed user actions.
2. **Basic feature flags are passive.** A plain toggle waits for a human to notice an outage, diagnose it, and manually flip the flag.
3. **Naive error thresholds cause false rollbacks.** If a shared DB or payment gateway fails, *every* variant breaks together — global thresholds falsely kill innocent feature flags.
4. **Unsafe recovery causes repeat outages.** Turning a broken flag straight back to 100% immediately recreates the crash.

### Core Engineering Principles
- **Fail Safe by Default:** Missing context, kill switches, emergency mode, or tripped states always resolve to a safe known-good fallback rather than throwing unhandled errors.
- **Pure Domain Core:** All evaluation, hashing, guardrail math, state transition rules, and correlation logic live in framework-free pure modules with zero Express or Mongoose imports.
- **No Silent Overwrites:** Auto-tripping locks the runtime state to `TRIPPED` without erasing the operator's saved rollout configuration or rules.
- **Full Explainability:** Every evaluation returns a step-by-step human-readable trace explaining *why* a user received a given variant.
- **Real Pipeline, Not Mock Animations:** Both the UI simulator and external `curl` calls pass through the exact same evaluation, ingestion, guardrail, and audit engines.
- **Independent Product Domain:** Focused strictly on application-level release safety (distinct from repo context graphs, on-call alert paging/deduplication, cluster monitoring, or cloud cost platforms).

---

## 3. Tech Stack

### Required Core Stack (MERN)
| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Database** | MongoDB (local or MongoDB Atlas) | Persists workspace config, feature flags, aggregated metric windows, and immutable audit logs |
| **Backend Runtime** | Node.js (LTS, e.g., v20+) | Server runtime and built-in `crypto` module for deterministic SHA-256 hashing |
| **API Framework** | Express.js | REST API routing, middleware pipeline, centralized error handling |
| **Frontend** | React.js (scaffolded with Vite) | Interactive control plane UI, live simulator, decision trace debugger |

### Recommended Supporting Libraries
| Layer | Package | Why It’s Chosen |
| :--- | :--- | :--- |
| **ODM** | `mongoose` | Schema definitions, indexes, validation hooks, clean query helpers |
| **Validation** | `zod` | Strict runtime validation for API payloads, rule builders, and guardrail configs |
| **Security & Middleware** | `helmet`, `cors`, `morgan` (or `pino`) | Secure HTTP headers, controlled cross-origin access, structured request logs |
| **Config** | `dotenv` | Environment variable loading |
| **Routing (UI)** | `react-router-dom` | Clean navigation across the 4 screens |
| **Styling (UI)** | Tailwind CSS | Fast, consistent, high-contrast operational dashboard UI |
| **Charts (UI)** | `recharts` | Clean Control vs. Treatment error-rate and p95 latency comparison charts |
| **Icons (UI)** | `lucide-react` | Crisp iconography for state badges, lock indicators, and controls |
| **HTTP Client (UI)** | Native `fetch` wrapper (or `axios`) | Unified API client with normalized error parsing |
| **Testing** | `vitest` (or `jest`) + `supertest` | Fast unit tests on pure domain engines + API integration tests |
| **Dev Runner** | `nodemon` (or `node --watch`) | Auto-reload backend during development |

---

## 4. High-Level System Architecture

### Component Flow Diagram

```mermaid
flowchart LR
    subgraph Clients["Clients & Triggers"]
        UI["React Control Plane UI"]
        CURL["External App / curl Request"]
        SIM["Built-in Live Simulator"]
    end

    subgraph API["Express.js API Layer"]
        MW["Validation (Zod) & Error Middleware"]
        R_FLAG["Flags & Workspace Routes"]
        R_EVAL["Evaluate Route"]
        R_SIM["Telemetry / Simulator Routes"]
        R_AUD["Audit & Health Routes"]
    end

    subgraph Domain["Pure Domain Engines (Zero DB/HTTP Imports)"]
        EV["evaluator.js\n(6-Step Precedence + SHA-256 Hash)"]
        SM["stateMachine.js\n(Allowed Transitions & Guards)"]
        GR["guardrail.js\n(Control vs Treatment Comparison)"]
        CR["correlation.js\n(Pre-Breach Change Lookup)"]
    end

    subgraph Services["Application Services"]
        SVC["FlagService / TelemetryService / AuditService / SeedService"]
    end

    subgraph DB["MongoDB"]
        C_WS[("workspaces")]
        C_FL[("flags")]
        C_MW[("metric_windows")]
        C_AU[("audit_logs")]
    end

    UI --> MW
    CURL --> MW
    SIM --> MW
    MW --> R_FLAG & R_EVAL & R_SIM & R_AUD
    R_FLAG & R_EVAL & R_SIM & R_AUD --> SVC
    SVC --> EV & SM & GR & CR
    SVC --> C_WS & C_FL & C_MW & C_AU
```

### Architectural Layer Responsibilities
1. **Routes (`routes/`)**: Thin HTTP handlers — parse params/query/body via Zod schemas, delegate to services, return structured JSON.
2. **Services (`services/`)**: Orchestrate DB reads/writes, call pure domain engines, persist resulting state changes and immutable audit logs together.
3. **Domain Engines (`domain/`)**: Pure, deterministic, side-effect-free JavaScript functions. Take plain objects, return plain objects. Trivially unit-testable without mocking MongoDB.
4. **Models (`models/`)**: Mongoose schemas, defaults, unique/compound indexes, timestamps.
5. **Middleware (`middleware/`)**: Request validation wrapper, 404 handler, centralized error formatter (maps domain errors, Zod errors, and Mongoose errors to consistent JSON responses).
6. **Seed Module (`seed/`)**: Idempotent workspace bootstrapper used both on first startup (optional) and by the `Reset Demo` endpoint.

### Telemetry & Auto-Trip Sequence

```mermaid
sequenceDiagram
    participant C as Simulator / App
    participant A as Telemetry Route
    participant S as TelemetryService
    participant G as guardrail.js
    participant M as stateMachine.js
    participant CR as correlation.js
    participant DB as MongoDB

    C->>A: POST /api/telemetry/window (flagKey, controlStats, treatmentStats)
    A->>S: recordWindow(validatedPayload)
    S->>DB: Load flag + recent audit_logs
    S->>G: evaluateGuardrail(flag, window)
    G-->>S: { verdict, nextBreachCount, delta, diagnostics }
    alt verdict == "FEATURE_REGRESSION" and nextBreachCount >= requiredWindows
        S->>M: assertTransition(flag.state, "TRIPPED", context)
        M-->>S: allowed
        S->>CR: findPrecedingChange(auditLogs, windowStart)
        CR-->>S: lastConfigChange
        S->>DB: Update flag (state="TRIPPED", lastTripSnapshot) + insert metric_window + append audit_log
    else verdict == "SHARED_OUTAGE"
        S->>DB: Keep flag state unchanged + set sharedOutageAlert + insert metric_window + append audit_log
    else verdict == "HEALTHY" / "WARNING" / "INSUFFICIENT_DATA"
        S->>DB: Update breachCount / state ("ACTIVE" or "WARNING") + insert metric_window
    end
    S-->>A: Updated flag, window verdict, audit entry
    A-->>C: 200 OK JSON
```

---

## 5. Repository & Folder Structure

```text
flagguard/
├── README.md
├── .env.example
├── package.json                  # Optional root scripts (dev, test, seed)
│
├── server/
│   ├── package.json
│   ├── src/
│   │   ├── index.js              # Entry point: connect DB, start HTTP server
│   │   ├── app.js                # Express app setup (exported for Supertest)
│   │   ├── config/
│   │   │   └── db.js             # Mongoose connection helper
│   │   ├── models/
│   │   │   ├── Workspace.js
│   │   │   ├── Flag.js
│   │   │   ├── MetricWindow.js
│   │   │   └── AuditLog.js
│   │   ├── domain/               # Pure, framework-free logic
│   │   │   ├── errors.js         # DomainError / InvalidTransitionError
│   │   │   ├── evaluator.js      # Consistent hashing + 6-step precedence
│   │   │   ├── stateMachine.js   # Allowed transitions + guard checks
│   │   │   ├── guardrail.js      # Variant-aware threshold & window logic
│   │   │   └── correlation.js    # Find last config change before breach
│   │   ├── validators/
│   │   │   └── schemas.js        # Zod schemas for all API inputs
│   │   ├── services/
│   │   │   ├── workspaceService.js
│   │   │   ├── flagService.js
│   │   │   ├── telemetryService.js
│   │   │   ├── simulatorService.js
│   │   │   ├── auditService.js
│   │   │   └── seedService.js
│   │   ├── routes/
│   │   │   ├── workspaceRoutes.js
│   │   │   ├── flagRoutes.js
│   │   │   ├── evaluateRoutes.js
│   │   │   ├── telemetryRoutes.js
│   │   │   └── auditRoutes.js
│   │   ├── middleware/
│   │   │   ├── validate.js
│   │   │   ├── notFound.js
│   │   │   └── errorHandler.js
│   │   └── seed/
│   │       └── sampleData.js     # 4 realistic flags + past trip history
│   └── tests/
│       ├── unit/
│       │   ├── evaluator.test.js
│       │   ├── stateMachine.test.js
│       │   ├── guardrail.test.js
│       │   └── correlation.test.js
│       └── integration/
│           └── api.test.js       # Supertest end-to-end API checks
│
└── client/
    ├── package.json
    ├── vite.config.js
    ├── index.html
    └── src/
        ├── main.jsx
        ├── App.jsx               # Routes + layout shell
        ├── api/
        │   └── client.js         # Centralized HTTP client
        ├── components/
        │   ├── Layout.jsx
        │   ├── EmergencyBanner.jsx
        │   ├── StateBadge.jsx
        │   ├── ConfirmModal.jsx
        │   ├── BreachGauge.jsx
        │   ├── MetricsChart.jsx
        │   ├── RuleBuilder.jsx
        │   ├── TraceViewer.jsx
        │   └── CurlSnippet.jsx
        └── pages/
            ├── OverviewPage.jsx      # Screen 1: Control Overview
            ├── FlagDetailPage.jsx    # Screen 2: Flag Detail & Guardrails
            ├── SimulatorPage.jsx     # Screen 3: Live Simulator & User Debugger
            └── AuditPage.jsx         # Screen 4: Audit & Correlation Timeline
```

---

## 6. MongoDB Data Models & Indexes

### 6.1 `workspaces` Collection
Stores global runtime settings for the demo/single workspace.

```js
{
  slug: "default",                     // unique index
  name: "ShopFlow Storefront",
  emergencyDegradeMode: false,         // global kill/shed switch
  emergencyActivatedAt: null,
  emergencyReason: null,
  updatedBy: "system",
  createdAt: Date,
  updatedAt: Date
}
```
**Indexes:** `{ slug: 1 }` (unique).

---

### 6.2 `flags` Collection
Core document representing a guarded feature flag, its rules, fallback contract, guardrail config, and runtime state.

```js
{
  key: "new-checkout-flow",            // unique, lowercase kebab-case
  name: "New Checkout Flow",
  description: "One-page checkout experience with express UPI/card flow",
  owner: "checkout-team",

  // Lifecycle state
  state: "ACTIVE",                     // DRAFT | ACTIVE | WARNING | TRIPPED | CANARY | OFF | ARCHIVED
  criticality: "critical",             // critical | non-critical (controls Emergency Mode impact)

  // Rollout configuration
  rolloutPercent: 40,                  // active serving percentage (0..100)
  savedRolloutPercent: 40,             // preserved when auto-tripped or in canary
  canaryStage: null,                   // null | 5 | 25

  // Variant payloads
  controlValue: "legacy-checkout",
  treatmentValue: "one-page-checkout",
  fallbackValue: "legacy-checkout",    // ALWAYS required

  // Explicit overrides
  overrides: {
    allowUserIds: ["qa_user_1"],
    blockUserIds: ["vip_hold_9"]
  },

  // Ordered attribute targeting rules (first match wins)
  rules: [
    {
      id: "rule_pro_in",
      name: "Pro users in India",
      conditions: [
        { attribute: "plan", operator: "eq", value: "pro" },
        { attribute: "region", operator: "in", value: ["IN", "SG"] }
      ],
      serveVariant: "treatment",       // treatment | control | fallback
      rolloutPercent: 100              // optional percentage inside matched rule
    }
  ],

  // Guardrail policy
  guardrails: {
    maxErrorDeltaPercent: 4.0,         // trip if (treatmentErr - controlErr) > 4.0%
    maxTreatmentErrorPercent: 8.0,     // absolute floor context for shared-outage check
    maxLatencyRatio: 2.0,              // trip if treatmentP95 > controlP95 * ratio + offset
    latencyOffsetMs: 250,
    sharedOutageErrorPercent: 10.0,    // if BOTH control & treatment >= this → shared outage
    minSamplesPerVariant: 10,          // ignore noisy tiny windows
    consecutiveBreachesToTrip: 3       // prevents flapping on single spikes
  },

  // Runtime guardrail tracking
  runtime: {
    consecutiveBreaches: 0,
    sharedOutageDetected: false,
    lastVerdict: "HEALTHY",            // HEALTHY | WARNING | FEATURE_REGRESSION | SHARED_OUTAGE | BASELINE_ANOMALY | INSUFFICIENT_DATA
    lastEvaluatedAt: Date,
    canaryHealthyWindows: 0
  },

  // Snapshot captured automatically when state enters TRIPPED
  lastTripSnapshot: {
    trippedAt: null,
    triggerReason: null,               // e.g. "ERROR_DELTA_EXCEEDED"
    controlErrorPercent: null,
    treatmentErrorPercent: null,
    errorDeltaPercent: null,
    controlP95Ms: null,
    treatmentP95Ms: null,
    precedingChange: null,             // { auditId, summary, actor, changedAt }
    acknowledged: false,
    acknowledgedBy: null
  },

  // Housekeeping metadata
  atFullRolloutSince: null,            // powers "Stale Flag" indicator
  createdAt: Date,
  updatedAt: Date
}
```
**Indexes:** `{ key: 1 }` (unique), `{ state: 1 }`, `{ criticality: 1 }`.

---

### 6.3 `metric_windows` Collection
Aggregated telemetry snapshots per flag — powers charts, breach inspection, and reproducible guardrail evaluation.

```js
{
  flagKey: "new-checkout-flow",
  windowStart: Date,
  windowEnd: Date,
  source: "simulator",                 // simulator | api | seed

  control: {
    requests: 40,
    errors: 0,
    errorPercent: 0.0,
    p95LatencyMs: 142
  },
  treatment: {
    requests: 35,
    errors: 3,
    errorPercent: 8.57,
    p95LatencyMs: 610
  },

  errorDeltaPercent: 8.57,
  verdict: "FEATURE_REGRESSION",       // HEALTHY | FEATURE_REGRESSION | SHARED_OUTAGE | BASELINE_ANOMALY | INSUFFICIENT_DATA
  consecutiveBreachesAfter: 2,
  notes: "Simulated bad deploy batch #2",
  createdAt: Date
}
```
**Indexes:** `{ flagKey: 1, windowEnd: -1 }`.

---

### 6.4 `audit_logs` Collection
Immutable append-only history (no update/delete endpoints exposed).

```js
{
  flagKey: "new-checkout-flow",        // null for workspace-level actions
  action: "AUTO_TRIPPED",              // CREATED | UPDATED_CONFIG | ROLLOUT_CHANGED | RULE_CHANGED | MANUAL_KILL | AUTO_TRIPPED | STATE_CHANGED | CANARY_STARTED | CANARY_PROMOTED | SHARED_OUTAGE_DETECTED | EMERGENCY_MODE_ON | EMERGENCY_MODE_OFF | DEMO_RESET
  actor: "guardrail-engine",           // user name or system engine name
  source: "auto",                      // manual | auto | simulator | system
  summary: "Auto-tripped to TRIPPED (Safe Mode): Treatment 9.2% vs Control 0.6%",
  before: { state: "WARNING", rolloutPercent: 40 },
  after: { state: "TRIPPED", rolloutPercent: 40 },
  isConfigChange: false,               // true for rollout/rule/override edits (used by correlation engine)
  metadata: {
    verdict: "FEATURE_REGRESSION",
    windowId: ObjectId,
    precedingAuditId: ObjectId
  },
  createdAt: Date
}
```
**Indexes:** `{ flagKey: 1, createdAt: -1 }`, `{ action: 1, createdAt: -1 }`, `{ isConfigChange: 1, flagKey: 1, createdAt: -1 }`.

---

## 7. Core Domain Engines (Pure Logic)

### 7.1 Deterministic Hashing & 6-Step Evaluation Engine

**Consistent Hash Bucket Function:**
```js
import crypto from "node:crypto";

export function computeBucket(flagKey, userId) {
  const hash = crypto
    .createHash("sha256")
    .update(`${flagKey}:${userId}`)
    .digest();
  // Read unsigned 32-bit integer for uniform distribution across 0..99
  return hash.readUInt32BE(0) % 100;
}
```
**Why this works cleanly:**
- Same `(flagKey, userId)` always maps to the exact same bucket (`0..99`).
- Increasing rollout from `20% → 50%` keeps buckets `0..19` on `treatment` and smoothly adds `20..49`.
- Including `flagKey` salts each flag independently so the same subset of users is not always placed in every beta rollout.

**6-Step Evaluation Precedence (First Match Wins):**
1. **Global Emergency Degrade Mode:** If `workspace.emergencyDegradeMode === true` and `flag.criticality === "non-critical"`, return `fallbackValue` (`reason: "EMERGENCY_DEGRADE_MODE"`).
2. **Flag State Gate:**
   - `DRAFT` → return `controlValue` (`reason: "FLAG_IN_DRAFT"`).
   - `OFF` / `ARCHIVED` → return `fallbackValue` (`reason: "FLAG_DISABLED"`).
   - `TRIPPED` → return `fallbackValue` (`reason: "FLAG_TRIPPED_SAFE_MODE"`).
   - *(Note: `TRIPPED` bypasses all overrides and rules so nothing leaks broken code.)*
3. **Explicit User Overrides:**
   - If `userId` in `overrides.blockUserIds` → return `controlValue` (`reason: "OVERRIDE_BLOCKED"`).
   - If `userId` in `overrides.allowUserIds` → return `treatmentValue` (`reason: "OVERRIDE_ALLOWED"`).
4. **Targeted Attribute Rules (Ordered):**
   - Supported operators: `eq`, `neq`, `in`, `not_in`, `contains`.
   - All conditions inside a rule use logical `AND`.
   - First matching rule wins; if rule specifies `rolloutPercent < 100`, apply `computeBucket(`${flag.key}:${rule.id}`, userId)`.
5. **Deterministic Percentage Rollout:**
   - Compute `bucket = computeBucket(flag.key, userId)`.
   - Determine effective percentage:
     - If `flag.state === "CANARY"`, cap strictly at `flag.canaryStage` (`5` or `25`).
     - Otherwise use `flag.rolloutPercent`.
   - If `bucket < effectivePercent` → return `treatmentValue` (`reason: "PERCENTAGE_ROLLOUT_MATCH"`).
   - Else → return `controlValue` (`reason: "PERCENTAGE_ROLLOUT_CONTROL"`).
6. **Safe Default Fallback:**
   - Missing `userId` or invalid context → return `fallbackValue` (`reason: "MISSING_USER_CONTEXT"`).

**Sample Output Payload:**
```json
{
  "flagKey": "new-checkout-flow",
  "variant": "treatment",
  "value": "one-page-checkout",
  "flagState": "ACTIVE",
  "reason": "PERCENTAGE_ROLLOUT_MATCH",
  "bucket": 34,
  "effectivePercent": 40,
  "trace": [
    "✓ Emergency Degrade Mode is OFF",
    "✓ Flag state is ACTIVE (eligible to serve)",
    "— No explicit override for user_289",
    "— Rule 'Pro users in India' did not match",
    "✓ Consistent hash bucket 34 < 40% rollout → TREATMENT"
  ]
}
```

---

### 7.2 Strict Flag Lifecycle State Machine

| Current State | Allowed Next States | Notes / Guards |
| :--- | :--- | :--- |
| `DRAFT` | `ACTIVE`, `OFF`, `ARCHIVED` | Enabling serves traffic per rollout % |
| `ACTIVE` | `WARNING`, `TRIPPED`, `OFF`, `ARCHIVED` | Manual kill → `OFF` or `TRIPPED`; auto-trip → `TRIPPED` |
| `WARNING` | `ACTIVE`, `TRIPPED`, `OFF` | Healthy window resets breaches → `ACTIVE`; `N/N` → `TRIPPED` |
| `TRIPPED` | `CANARY`, `OFF`, `ARCHIVED` | **Direct `TRIPPED → ACTIVE` is BLOCKED.** Must acknowledge `lastTripSnapshot` to start `CANARY` at 5% |
| `CANARY` | `CANARY` (5% → 25%), `ACTIVE`, `TRIPPED`, `OFF` | Promoting `CANARY → ACTIVE` requires verified healthy canary window(s); any regression snaps straight back to `TRIPPED` |
| `OFF` | `ACTIVE`, `DRAFT`, `ARCHIVED` | Manual re-enable |
| `ARCHIVED` | *(terminal)* | Read-only historical record |

Any disallowed transition throws an `InvalidTransitionError` returned as `409 Conflict` with a clear explanation (e.g., `"Cannot transition directly from TRIPPED to ACTIVE. Acknowledge the trip snapshot and start CANARY recovery first."`).

---

### 7.3 Variant-Aware Guardrail Evaluator

Given `(flag, controlStats, treatmentStats)`:

1. **Compute Error Rates:**
   - `controlErrorPct = (control.errors / control.requests) * 100`
   - `treatmentErrorPct = (treatment.errors / treatment.requests) * 100`
   - `deltaPct = treatmentErrorPct - controlErrorPct`
2. **Minimum Sample Guard:**
   - If `control.requests < minSamplesPerVariant || treatment.requests < minSamplesPerVariant`:
     - Return `verdict: "INSUFFICIENT_DATA"`; do **not** increment or reset breach count.
3. **Shared Outage Check (Evaluated FIRST to prevent false rollbacks):**
   - If `controlErrorPct >= sharedOutageErrorPercent && treatmentErrorPct >= sharedOutageErrorPercent && Math.abs(deltaPct) < maxErrorDeltaPercent`:
     - Return `verdict: "SHARED_OUTAGE"`; do **not** trip the flag. Raise `sharedOutageDetected = true`.
4. **Feature Regression Check (Treatment significantly worse than Control):**
   - `errorBreach = deltaPct > maxErrorDeltaPercent`
   - `latencyBreach = treatment.p95LatencyMs > (control.p95LatencyMs * maxLatencyRatio + latencyOffsetMs)`
   - If `errorBreach || latencyBreach`:
     - `nextBreachCount = flag.state === "CANARY" ? required : flag.runtime.consecutiveBreaches + 1` *(instant re-trip during canary!)*
     - Return `verdict: "FEATURE_REGRESSION"` and `shouldTrip = nextBreachCount >= required`.
5. **Baseline Anomaly Check:**
   - If `controlErrorPct >= sharedOutageErrorPercent && treatmentErrorPct < controlErrorPct - maxErrorDeltaPercent`:
     - Return `verdict: "BASELINE_ANOMALY"`; do **not** trip healthy Treatment.
6. **Healthy Window:**
   - Return `verdict: "HEALTHY"`, reset `consecutiveBreaches = 0`, clear `sharedOutageDetected = false`, and increment `canaryHealthyWindows` if in `CANARY`.

---

### 7.4 Rollout Correlation Engine

When a flag transitions to `TRIPPED`:
- Query the most recent `audit_logs` entry for `flagKey` where `isConfigChange === true` and `createdAt <= windowStart`.
- Attach `{ auditId, summary, actor, changedAt, elapsedSeconds }` directly onto `flag.lastTripSnapshot.precedingChange`.
- This surfaces exact causal context without manual log digging (e.g., *"Rollout changed from 20% → 50% by Vedant 2m 14s before breach"*).

---

### 7.5 Global Emergency Degrade Mode

- Stored on the `workspaces` document (`emergencyDegradeMode`).
- Evaluated at **Step 1** of the precedence ladder so it takes effect instantaneously for all flags marked `criticality: "non-critical"`.
- Toggling Emergency Mode never mutates individual flags' saved rollout percentages or targeting rules — turning it off cleanly restores normal serving.
- Logs an immutable workspace-level `EMERGENCY_MODE_ON` / `EMERGENCY_MODE_OFF` audit entry.

---

## 8. REST API Specification

### Standard Response & Error Format
```json
// Error response
{
  "error": {
    "code": "INVALID_STATE_TRANSITION",
    "message": "Cannot jump directly from TRIPPED to ACTIVE. Start CANARY recovery first.",
    "details": null
  }
}
```
HTTP Status Codes: `200 OK`, `201 Created`, `400 Bad Request` (validation error), `404 Not Found`, `409 Conflict` (duplicate key or illegal state transition), `500 Internal Server Error`.

### Endpoints Table

#### Workspace & Demo Utilities
| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/workspace` | Fetch workspace state (`emergencyDegradeMode`, summary counts) |
| `PATCH` | `/api/workspace/emergency` | Toggle Global Emergency Degrade Mode (`{ enabled, reason, actor }`) |
| `POST` | `/api/workspace/reset` | Wipe & re-seed the 4 realistic demo flags, history, and audit log |
| `GET` | `/api/health` | Health check (`{ status: "ok", db: "connected" }`) |

#### Flag Management & Lifecycle
| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/flags` | List all flags (optional query filters: `state`, `criticality`, `stale`) |
| `GET` | `/api/flags/:key` | Fetch single flag detail + recent metric windows + latest trip snapshot |
| `POST` | `/api/flags` | Create a new flag (requires `key`, `name`, `fallbackValue`, `controlValue`, `treatmentValue`) |
| `PATCH` | `/api/flags/:key` | Update config (rollout %, rules, overrides, guardrails, criticality) — logs `isConfigChange: true` |
| `POST` | `/api/flags/:key/transition` | Execute validated state transition (`{ targetState, actor, reason, acknowledgeTrip, canaryStage }`) |
| `DELETE` | `/api/flags/:key` | Archive/soft-delete (transitions to `ARCHIVED` to preserve audit integrity) |

#### Live Evaluation Endpoint (UI Debugger + External `curl` Proof)
| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/evaluate` | Query params: `?flag=<key>&userId=<id>&plan=<tier>&region=<code>` — returns decision + full trace |
| `POST` | `/api/evaluate` | Body: `{ flagKey, context: { userId, ...attributes } }` — supports arbitrary nested/custom attributes |

#### Telemetry & Live Simulator
| Method | Path | Purpose |
| :--- | :--- | :--- |
| `POST` | `/api/telemetry/window` | Ingest one aggregated Control vs. Treatment window and execute guardrail evaluation |
| `GET` | `/api/telemetry/:flagKey` | List recent aggregated windows for charting (default limit: 20) |
| `POST` | `/api/simulator/:flagKey/run` | Trigger one realistic scenario batch (`{ scenario: "normal" | "bad_deploy" | "shared_outage" | "low_sample", batches?: 1..5 }`) through the **real** telemetry + guardrail pipeline |

#### Audit & Correlation Timeline
| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/audit` | Query immutable logs with filters (`flagKey`, `action`, `source`, `limit`, `before`) |

---

## 9. Frontend Screens & UI Breakdown

### Screen 1: Control Overview (`/`)
- Top global **Emergency Degrade Mode** banner/toggle showing how many `non-critical` flags will switch to fallback.
- Summary stat cards: Active, Warning, Tripped, Canary, Total Non-Critical Flags.
- Flag grid/table with: State Badge, Rollout %, Criticality tag, mini error delta indicator, Stale-flag warning (if stuck at `100%`), quick Manual Kill button.
- Actions: **Create Flag** modal and **Reset Demo Workspace** button.

### Screen 2: Flag Detail & Guardrails (`/flags/:key`)
- Header with state badge, lock indicator (when `TRIPPED`), and state-gated action buttons (*Enable*, *Kill*, *Acknowledge & Start Canary 5%*, *Advance Canary 25%*, *Promote to Active*).
- **Rollout & Targeting panel:** Slider (`0–100%`), explicit Allow/Block user ID inputs, ordered Rule Builder (`attribute / operator / value / variant`).
- **Fallback & Guardrail panel:** Required Safe Fallback preview, error delta %, latency ratio, shared outage threshold, min samples, consecutive windows count.
- **Last Trip Snapshot card** (visible when tripped or previously tripped) showing Control vs. Treatment stats + correlated preceding change.
- **Copyable `curl` Snippet** showing live external evaluation URL for this flag.

### Screen 3: Live Simulator & User Debugger (`/simulator`)
- Flag selector dropdown (defaults to `new-checkout-flow`).
- **3 Scenario Trigger Buttons** + `Low Sample` edge-case button + `Reset Demo`:
  - *Send Normal Traffic*
  - *Trigger Bad Deploy (Treatment Only)*
  - *Trigger Shared Server Outage (Both Variants)*
- **Live Breach Gauge** (`0/3 → 1/3 → 2/3 → 3/3`) and verdict status banner (distinct styling for `FEATURE_REGRESSION` vs. `SHARED_OUTAGE`).
- **Recharts Side-by-Side Line/Bar Charts:** Control vs. Treatment error rate (%) and p95 latency (ms) across recent windows.
- **“Preview as User” Live Debugger:** Inputs for `userId`, `plan`, `region`, custom attributes → displays resulting variant, hash bucket, and the complete 6-step decision trace card.

### Screen 4: Audit & Correlation Timeline (`/audit`)
- Filter bar: Flag key, Source (`manual`, `auto`, `simulator`, `system`), Action type.
- Chronological feed showing actor, timestamp, action badge, summary text, and expandable JSON `before → after` diff.
- Highlights `isConfigChange` entries correlated to any subsequent `AUTO_TRIPPED` event.
- Client-side **Export Incident Summary (Markdown/JSON)** button.

---

## 10. Pre-Seeded Workspace & Live Simulator Design

The workspace seeds **4 realistic flags** for a sample e-commerce app (`ShopFlow Storefront`) so reviewers immediately see every lifecycle state without facing an empty screen:

| Flag Key | Initial State | Rollout | Criticality | Safe Fallback | Seeded Story |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `new-checkout-flow` | `ACTIVE` | `40%` | `critical` | `legacy-checkout` | Healthy baseline windows seeded; ideal flag to run live simulator scenarios against |
| `ai-recommendations` | `TRIPPED` | `50%` *(locked)* | `non-critical` | `popular-items-list` | Includes a seeded past `AUTO_TRIPPED` snapshot (`9.2%` vs `0.6%`) correlated to a `20% → 50%` ramp 2 minutes prior — ready for Canary Recovery |
| `smart-search` | `CANARY` | `5%` *(capped)* | `non-critical` | `basic-keyword-search` | Mid-recovery after an earlier latency regression — shows staged re-entry and instant re-trip rules |
| `express-refunds` | `OFF` | `0%` | `non-critical` | `manual-ticket-queue` | Demonstrates manual off state and flips safely inside non-critical Emergency Mode bundles |

### Simulator Scenario Distributions
- **`normal`:** Control `0.4–1.0%` errors (`130–160ms` p95), Treatment `0.5–1.2%` errors (`140–175ms` p95), `35–55` requests each.
- **`bad_deploy`:** Control stays healthy (`0.5–0.9%`, `135–155ms`), Treatment spikes (`7.5–11.5%`, `520–720ms`), `35–55` requests each → pushes breach counter upward until `AUTO_TRIPPED`.
- **`shared_outage`:** Both Control and Treatment spike together (`16–22%` errors, `900–1200ms` p95, small delta) → triggers `SHARED_OUTAGE` without killing the flag.
- **`low_sample`:** Only `2–6` requests per variant with `1–2` errors → verifies `INSUFFICIENT_DATA` guard holds steady.

---

## 11. Validation, Error Handling & Security Hygiene

- **Strict Input Validation (Zod):**
  - `key`: regex `^[a-z0-9-]+$`, length `3–64`.
  - `rolloutPercent`: integer `0..100`.
  - `fallbackValue`: required, non-empty.
  - `guardrails`: positive bounded numbers (`consecutiveBreachesToTrip` `1..10`, `minSamplesPerVariant` `1..1000`, `maxErrorDeltaPercent` `0.1..100`).
  - `rules`: validated operator enum and non-empty attribute names.
- **No `eval()` / Dynamic Code Execution:** Targeting rules are evaluated strictly via explicit operator switch logic.
- **No Prototype Pollution / Unsafe Keys:** Reject `__proto__`, `constructor`, and `prototype` attribute keys when evaluating nested contexts.
- **Safe Database Queries:** Use Mongoose schemas/typed parameters only; sanitize query filters against Mongo operator injection (`$where`, `$ne`).
- **Centralized Error Handler:** Never leak raw stack traces in production responses; return clean `{ error: { code, message, details } }` JSON.
- **Append-Only Audit Trail:** No `PATCH` or `DELETE` endpoint exists for `audit_logs`.
- **Rate / Header Hygiene:** Enable `helmet()` and configure `cors()` via environment variable.
- **Honest Known Limitations (Document in README):** No auth/SSO/RBAC in v1, single workspace, telemetry ingested via REST/simulator rather than live APM streaming, no automated multi-region sync.

---

## 12. Testing & Verification Strategy

### Unit Tests (Pure Domain Engines — Zero DB Needed)
- **`evaluator.test.js`:**
  - Deterministic bucket repeatability for identical `(flagKey, userId)`.
  - Bucket independence across different `flagKey` values.
  - Stability when ramping `20% → 50%` (no user in `0..19` drops off Treatment).
  - Precedence correctness: Emergency Mode overrides rules; `TRIPPED` overrides Allow Lists; Allow List overrides Rules; Rules override Percentage Rollout; Missing `userId` returns Safe Fallback.
  - `CANARY` state strictly caps effective rollout percentage even when `savedRolloutPercent` is `80%`.
- **`stateMachine.test.js`:**
  - Every allowed transition succeeds.
  - `TRIPPED → ACTIVE` throws `InvalidTransitionError`.
  - `TRIPPED → CANARY` fails when `acknowledgeTrip` is false.
  - `ARCHIVED` rejects all outgoing transitions.
- **`guardrail.test.js`:**
  - `INSUFFICIENT_DATA` neither increments nor resets `consecutiveBreaches`.
  - Single spike enters `WARNING` without tripping; healthy next window resets counter to `0`.
  - `N` consecutive breaches trip the flag.
  - Correlated Control + Treatment spikes return `SHARED_OUTAGE` and do **not** trip.
  - Latency ratio breach triggers regression even when error rates stay flat.
  - Canary regression snaps straight back to `TRIPPED` on first breach.
- **`correlation.test.js`:**
  - Picks the latest `isConfigChange: true` entry before `windowStart`, ignoring unrelated manual checks or entries after `windowStart`.
  - Returns `null` gracefully when no prior config change exists.

### Integration Tests (`supertest` against test MongoDB)
- Create flag → reject duplicate key (`409`).
- Reject invalid rollout percent `150` (`400`).
- `GET /api/evaluate` returns `treatment`, run `bad_deploy` batches until `TRIPPED`, re-run exact same `GET /api/evaluate` → confirm `fallback` (`FLAG_TRIPPED_SAFE_MODE`).
- Attempt illegal `POST /api/flags/:key/transition` to `ACTIVE` from `TRIPPED` → confirm `409`.
- Toggle Global Emergency Mode ON → confirm `non-critical` flag returns fallback while `critical` flag keeps serving.
- `POST /api/workspace/reset` cleanly restores all 4 seeded flags.

---

## 13. Environment Variables & Setup Guide

### `.env.example` (Server)
```env
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/flagguard
CLIENT_ORIGIN=http://localhost:5173
AUTO_SEED_IF_EMPTY=true
NODE_ENV=development
```

### `.env.example` (Client)
```env
VITE_API_BASE_URL=http://localhost:5000/api
```

### Local Run Commands (Once Implemented)
```bash
# 1. Install backend dependencies and start API
cd server && npm install && npm run dev

# 2. Run domain unit tests & API integration tests
cd server && npm test

# 3. Install frontend dependencies and start UI
cd client && npm install && npm run dev
```

---

## 14. Scope Boundaries (In Scope vs. Out of Scope)

| In Scope | Out of Scope (Future Extensions) |
| :--- | :--- |
| Full MERN CRUD + targeting rules + explicit overrides | Multi-tenant orgs, SSO/OAuth, RBAC approval gates |
| Consistent SHA-256 hashing + 6-step evaluation trace | Published npm/Python client SDKs with local caching |
| Strict state machine + Canary recovery enforcement | Live APM/telemetry connectors (Prometheus, Datadog, OTel) |
| Variant-aware guardrail evaluation & shared outage detection | Distributed streaming pipelines (Kafka/Redis Cluster) |
| Global Emergency Degrade Mode for non-critical flags | Slack/PagerDuty/email alerting integrations |
| Pre-seeded workspace, live simulator, curl proof, demo reset | Automated stale-flag PR creation in GitHub |
| Immutable audit & pre-breach correlation timeline | Multi-environment promotion workflows (dev/staging/prod) |
| Zod validation, centralized error handling, unit & API tests | Authentication/user account management |

---

## 15. Code0 Documentation Guide (Verification Checklist)

Use **Code0** directly on real engineering tasks and record **3–5 concrete entries** in the final repository `README.md` using the structure: *Task → How Code0 Helped → What I Independently Verified → Final Outcome*.

Strong candidate activities while building FlagGuard:
1. **Consistent Hashing & Bucket Stability:** Building/reviewing `evaluator.js` — independently verify via unit tests that users stay in their bucket across `20% → 50%` ramps and hashes are salted independently per `flagKey`.
2. **Guardrail Window & Boundary Edge Cases:** Checking `>` vs `>=`, `INSUFFICIENT_DATA` leaving breach counts untouched, and resetting counters on healthy recovery windows.
3. **Shared Outage False-Positive Prevention:** Verifying the evaluation order so correlated Control + Treatment failures emit `SHARED_OUTAGE` instead of falling into the `FEATURE_REGRESSION` trip branch.
4. **State Machine Transition Guards:** Ensuring `TRIPPED → ACTIVE` is rejected both in domain logic and at the Express HTTP layer (`409 Conflict`), and `TRIPPED` bypasses Allow Lists during evaluation.
5. **Input Validation & Integration Testing:** Writing Zod schemas and Supertest tests to confirm malformed payloads, prototype-pollution keys, and duplicate keys are handled cleanly.

---

## 16. How FlagGuard Is Useful in the Real World

Modern engineering teams like **Stripe, Netflix, Shopify, Meta, and LaunchDarkly** rely on progressive delivery, circuit breakers, and graceful degradation to ship rapidly without risking catastrophic outages. FlagGuard implements those exact operational primitives in a clean, understandable system.

### Concrete Real-World Use Cases
1. **Payment & Checkout Regressions:** A checkout update fails silently for a slice of users or a specific browser. FlagGuard catches Treatment error rate diverging from Control and automatically flips everyone to the legacy checkout in seconds — saving lost revenue without waiting for a rollback build.
2. **Third-Party Dependency Outages:** When an SMS/OTP gateway, search vendor, maps API, or payment provider degrades, both old and new code fail together. FlagGuard recognizes a shared outage instead of blaming an innocent release, and lets the team activate **Emergency Degrade Mode** to fall back to cached or queued behavior while core workflows remain up.
3. **Flash Sales & Traffic Spikes:** During viral launches or peak sales, expensive features (AI recommendations, heavy analytics, PDF exports) can overwhelm database resources. Shedding `non-critical` flags immediately protects browsing, login, and checkout.
4. **Mobile App Constraints:** Unlike web deployments, mobile apps cannot force instant client updates. Server-controlled flags allow engineering teams to disable broken features remotely by region, plan tier, or OS version with zero app-store review delay.
5. **Faster, Blameless Incident Debugging:** The immutable correlation timeline replaces guesswork (*“who changed what?”*) by automatically pairing every auto-trip with the exact configuration change that preceded it.

### Operational Impact Comparison
| Dimension | Without Guarded Rollouts | With FlagGuard |
| :--- | :--- | :--- |
| **Time to Mitigate a Bad Release** | Minutes to tens of minutes (revert → rebuild → redeploy) | Seconds (automatic trip to Safe Fallback) |
| **Users Impacted by a Bug** | Up to 100% on full-traffic deploys | Bounded to the rollout slice & breach window |
| **False Rollbacks During Outages** | Common under naive global error rules | Minimized via Control vs. Treatment delta comparison |
| **Repeat Outage During Recovery** | Frequent when re-enabling straight to 100% | Prevented via locked `TRIPPED` state & staged canary gate |
| **Debugging Root Cause** | Manual Slack/log hunting | Immediate correlated pre-breach change snapshot |
| **Release Confidence** | Fear-driven deploy freezes | Safe, controlled, verifiable progressive delivery |

### Who Benefits Inside Real Organizations
- **Backend & Product Engineers:** Ship risky changes safely behind flags, test with user overrides, and debug user-specific issues instantly via decision traces.
- **Tech Leads & Release Owners:** Ramp features using objective health guardrails instead of babysitting dashboards after every merge.
- **Product & Ops Teams:** Enable betas for targeted cohorts (plan tiers/regions) and pause failing experiments without asking engineers for emergency hotfixes.
- **QA & Customer Support:** Answer *“Why did this user see the fallback screen?”* in seconds using the live trace debugger.
