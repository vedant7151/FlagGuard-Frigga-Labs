# FlagGuard

Preview a ShopFlow feature flag for one user at a time. The React client displays the decision and ordered trace returned by Express.

## Local setup

Use Node.js 22.13+ or Node.js 24+, npm and a running MongoDB instance. From the repository root run these commands in order.

```sh
npm ci
npm run seed
npm run dev
```

Open [Preview as User](http://localhost:5173/simulator). The root URL redirects there. Check [API health](http://127.0.0.1:5000/api/health) for a connected database.

Open [Control overview](http://localhost:5173/overview) to check emergency mode and flag states. Search by name or key and filter by state, criticality or stale status. Workspace totals include archived flags and stay fixed while filtering. **Refresh** reads the workspace and flag list again. These separate reads can reflect slightly different moments.

The dashboard uses `GET /api/workspace` and `GET /api/flags?view=overview`. The optional view adds criticality, configured rollout, canary stage when present and a stale indicator for flags at full rollout for at least 30 days. Configured rollout does not measure actual exposure. The default flag list still returns key, name and state.

Defaults use MongoDB at `mongodb://127.0.0.1:27017/flagguard`. To override them, copy the relevant workspace's `.env.example` to `.env` in the same folder and restart both servers. Match server `CLIENT_ORIGIN` to the browser origin and client `VITE_API_BASE_URL` to the API including `/api`. Keep credentials on the server. The client URL is public.

Startup seeds an empty workspace automatically unless `AUTO_SEED_IF_EMPTY=false`. Explicit seeding restores missing records and preserves edits.

## Try a preview

With the original seed data, select a flag, enter the user ID and click **Run preview**. Leave other fields empty unless specified.

| Flag | User ID | Expected result |
| --- | --- | --- |
| new-checkout-flow | qa_user_1 | treatment, OVERRIDE_ALLOWED |
| new-checkout-flow | vip_hold_9 | control, OVERRIDE_BLOCKED |
| ai-recommendations | qa_user_1 | fallback, FLAG_TRIPPED_SAFE_MODE |
| new-checkout-flow | blank | fallback, MISSING_USER_CONTEXT |

For a targeting rule, use checkout with user `regular`, plan `pro` and region `SG`. Custom attributes accept a JSON object such as `{"org":{"tags":["beta"]}}`. Enter userId, plan and region only in their dedicated fields.

Compare the result and trace with these requests in Bash or PowerShell 7.3+ (use curl.exe on Windows).

```sh
curl 'http://127.0.0.1:5000/api/evaluate?flag=new-checkout-flow&userId=regular&plan=pro&region=SG'
curl -H 'Content-Type: application/json' -d '{"flagKey":"new-checkout-flow","context":{"userId":"regular","plan":"pro","region":"SG"}}' http://127.0.0.1:5000/api/evaluate
```

Clear plan and region, run again and note the bucket. Stop both processes with Ctrl+C, restart with `npm run dev` and repeat the same request. The bucket should stay the same.

## Verify Preview as User

Run `npm run verify:preview` from the root with the original ShopFlow records in local MongoDB at `127.0.0.1:27017/flagguard`. This check uses the local demo database regardless of the URI in your environment. It does not seed, reset or edit flags. If the local database is empty, confirm the seed command targets this database before running it.

The check builds the client, starts a temporary loopback server and opens an isolated headless Edge or Chrome window. Set `PREVIEW_BROWSER` to a Chromium executable path if your installation is elsewhere. You can leave the development servers running.

The check compares rendered decisions and traces against GET and POST for the two checkout overrides, the tripped flag, a targeting rule and a percentage rollout. It starts a fresh server, database connection and browser for the second pass. A passing run reports matching results and saves `client/dist/preview-check/preview.png`. Copy the screenshot before rebuilding if you need to keep it.

## Manage flags through the API

These Bash examples create a draft, enable it, change the rollout and check the decision. Use a fresh key for each run because archived keys remain reserved.

```sh
api=http://127.0.0.1:5000/api
flag="$api/flags/cart-demo"
curl -H 'Content-Type: application/json' -d '{"key":"cart-demo","name":"Cart demo","controlValue":"old","treatmentValue":"new","fallbackValue":"safe","actor":"dev"}' "$api/flags"
curl -H 'Content-Type: application/json' -d '{"targetState":"ACTIVE","actor":"dev","reason":"Start trial"}' "$flag/transition"
curl -X PATCH -H 'Content-Type: application/json' -d '{"rolloutPercent":100,"actor":"dev"}' "$flag"
curl "$api/evaluate?flag=cart-demo&userId=regular"
curl "$api/flags?state=ACTIVE&criticality=non-critical&stale=false"
curl "$flag"
curl -H 'Content-Type: application/json' -d '{"targetState":"OFF","actor":"dev","reason":"End trial"}' "$flag/transition"
curl -X DELETE -H 'Content-Type: application/json' -d '{"actor":"dev"}' "$flag"
```

The trial returns treatment `new` at 100%. OFF and ARCHIVED return fallback `safe`. DELETE archives the record. Flag detail includes the last trip and up to ten recent metric windows. The stale filter selects flags at full rollout for at least 30 continuous days.

Use the transition endpoint for state changes. A TRIPPED flag requires `{"targetState":"CANARY","canaryStage":5,"acknowledgeTrip":true,"actor":"dev","reason":"Investigated trip"}` to start recovery. After a healthy window at 5%, request `{"targetState":"CANARY","canaryStage":25,"actor":"dev","reason":"Healthy at 5%"}`. After a fresh healthy window at 25%, request ACTIVE to restore the saved rollout. Promotions are manual. Missing evidence returns HTTP 409. A canary configuration change resets the evidence requirement.

Flag changes queue audit events with the flag write. Pending events retry on server restart. Actor names are self-reported. Keep this unauthenticated API local.

## Manage flags in the local demo

In **Control overview**, select **Create flag**. Supply a permanent lowercase kebab-case key (3–64 characters), name, control, treatment and safe fallback. The server creates a draft at 0% rollout. The audit actor defaults to `local`. You can include a reason for each change.

On the detail page, **Edit flag** updates basic settings and variant values. An assigned owner can be replaced but cannot be cleared. Changes can affect evaluations immediately. Saving during CANARY resets the healthy window count. Rollout, guardrail thresholds and targeting rules stay unchanged.

**Archive flag** requires confirmation and is available for DRAFT, ACTIVE, TRIPPED and OFF. Archived records are read-only and retain their history. If a save succeeds but the page cannot refresh, **Retry** only reloads the flag. Keep this unauthenticated demo local.

### Configure targeting and guardrails

1. Open a flag and select **Edit targeting**. Use the slider or enter an integer from 0 through 100. Rollout is locked during TRIPPED and CANARY. Enter one user ID per line. Blocking takes precedence over allowing.
2. Add and reorder rules. All conditions in a rule must match. Use dot-separated attributes such as `org.plan`. Enter JSON values such as `"pro"`, `42` or `true`. Use a nonempty array such as `["IN","SG"]` for `in` and `not_in`. Choose a variant and optional rule rollout. Removing every rule and saving clears the list.
3. Save targeting before opening another editor. Use **Edit guardrails** to review the fallback and change thresholds. Use **Edit flag** to change the fallback itself. The server stores the treatment error limit for reference. It uses error delta and latency to detect regressions after checking sample size and shared outages.
4. Check the decision in Preview as User. **Copy command** on Flag Detail copies a shell example for `demo-user` using the configured API address. Copying does not send an evaluation request.

### Emergency mode and monitoring

**Enable emergency mode** in Control Overview requires an actor, reason and confirmation. Every non-critical flag serves fallback, even for allowed users. The impact estimate uses all flags regardless of filters. OFF, TRIPPED and ARCHIVED flags already serve fallback. Critical flags retain their normal evaluation. **Disable emergency mode** resumes normal evaluation.

The overview's error delta is the latest recorded treatment error rate minus the control rate, in percentage points. Missing measurements are unavailable. In Live traffic, compare error rates and p95 latency over recent windows, oldest first. The table provides exact window times and separates missing samples from zero. The breach meter and latest verdict come from the server.

## Enable, stop and recover a flag

Open a DRAFT or normally disabled OFF flag from **Control overview** and select **Enable** to activate its configured rollout. Every lifecycle action requires an actor, a reason and confirmation. Check the flag key in the dialog before confirming.

Switching from TRIPPED or CANARY to OFF pauses recovery. The flag serves fallback and its rollout stays locked. Acknowledge the trip again to restart at 5%. The server rejects direct activation and a return to DRAFT during this pause.

During recovery, all treatment decisions share the same flag bucket limit, including allowed users and matching rules. The lower of the configured rollout and the current canary stage sets this limit. Preview shows `CANARY_CAP` when the limit overrides targeted treatment. A 5% stage admits buckets 0–4, so a small sample of users can have a different observed percentage.

For ACTIVE, WARNING or CANARY flags, **Manual kill** in the overview or on the detail page switches evaluations to fallback and records a trip. To restore the saved rollout, open the flag details and follow these steps.

1. Select **Start canary at 5%**, acknowledge the trip and confirm.
2. After a healthy measurement at 5%, select **Refresh evidence** and **Advance to 25%**.
3. Collect a new healthy measurement at 25%, refresh the evidence and select **Promote to active**.

Use [Live traffic](http://localhost:5173/traffic) to generate measurements in a disposable demo workspace. The server validates each transition. A regression during a canary can trip the flag again. After a conflict or lost response, use **Refresh state** to check what happened. If the change was saved but the refresh failed, **Retry** only repeats the read.

## Inspect a flag

Select a flag name in [Control overview](http://localhost:5173/overview) or open [checkout details](http://localhost:5173/flags/new-checkout-flow). The page uses `GET /api/flags/:key` to show the configured rollout, fallback, guardrails and up to ten recent measurement windows. Times use your local time zone. Error rates are percentages and the error delta uses percentage points (pp).

The last trip remains visible during recovery when a snapshot is available. A preceding configuration change provides timing context and does not establish the cause. Missing measurements appear as **Unavailable**. Select **Back to overview** to inspect another flag.

## Inspect audit history

Linked automatic trips and configuration changes share a change reference even when they appear on different pages. A reference identifies the recorded preceding change without proving causation. Older demo trips need their original measurement window for reconstruction.

Apply filters before choosing **Export Markdown** or **Export JSON**. Each export includes loaded events and all remaining matching pages from the current timeline. Reapply filters first to include newly arrived events. Changing pages or filters cancels an in-progress export. A failed export does not download partial data. Files omit raw snapshots but include summaries, actors, timestamps, available verdicts and correlation information. Review these before sharing.

Open the [Audit timeline](http://localhost:5173/audit) to review changes in local time. Leave the flag key blank to include workspace events. Enter exact, case-sensitive filters and select **Apply filters**. Choose **View details** to compare recorded snapshots and inspect metadata when available. **Load older events** keeps the applied filters. **Clear** returns to the latest unfiltered events.

Use `GET /api/audit` on the local demo only. The endpoint requires no sign-in and snapshots can contain targeting data. Without filters it returns flag and workspace events newest first. Workspace events have a null `flagKey`. Events include before and after snapshots and correlation metadata when recorded.

Combine exact, case-sensitive filters such as `flagKey=cart-demo`, `action=CREATED` and `source=manual`. Use uppercase action names and lowercase sources such as `auto` or `seed`. The default `limit` is 20 events per page, with a range of 1–100. Malformed, repeated or unknown parameters return HTTP 400.

In PowerShell, keep the filters unchanged and pass each opaque `nextBefore` back as `before` until it is null. Events with identical timestamps use descending database ID order.

```powershell
$url = "http://127.0.0.1:5000/api/audit?flagKey=cart-demo&source=manual&limit=5"
$page = Invoke-RestMethod $url
$page.events
while ($page.nextBefore) {
  $page = Invoke-RestMethod "$url&before=$($page.nextBefore)"
  $page.events
}
```

## Submit telemetry and inspect guardrails

Use trusted local data only. Reports change the flag's serving state. The server accepts completed measurement windows for ACTIVE, WARNING and CANARY flags. It computes the rates, verdict and health counters. Clients supply request and error counts and p95 latency in milliseconds for each variant.

Run this PowerShell example while the `cart-demo` flag above is ACTIVE, before disabling or archiving it. It sends one regression and fetches recent history.

```powershell
$api = "http://127.0.0.1:5000/api"
$end = [DateTime]::UtcNow
$body = @{
  flagKey = "cart-demo"
  windowStart = $end.AddSeconds(-10).ToString("o")
  windowEnd = $end.ToString("o")
  control = @{ requests = 100; errors = 1; p95LatencyMs = 100 }
  treatment = @{ requests = 100; errors = 9; p95LatencyMs = 150 }
} | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "$api/telemetry/window" -ContentType "application/json" -Body $body
Invoke-RestMethod "$api/telemetry/cart-demo?limit=5"
```

Send ISO timestamps with a timezone. Start each window at or after the last accepted end and, during recovery, at or after the current stage began. Duplicate, overlapping and older windows return 409. Invalid or future windows return 400. History returns newest first with a default limit of 10 and a maximum of 100.

With the default settings, the example's eight percentage point error increase exceeds the four point threshold. Treatment p95 above twice control p95 plus 250 ms also counts as a breach. Equality at either cutoff does not count. The first regression enters WARNING. Three consecutive breaches trigger TRIPPED and fallback. During CANARY a single regression trips immediately.

Fewer than 10 requests in either variant preserves the breach count. When both error rates reach 10% and differ by less than four points, a shared outage takes precedence over regression. Shared outages and baseline anomalies preserve the count and provide no recovery evidence. A healthy window clears warnings and resets the count. Inspect `GET /api/flags/cart-demo` for the trip snapshot and most recent configuration change at or before the triggering window. Timing alone cannot establish causation.

Run `npm test -w server -- tests/integration/telemetry.test.js` for the telemetry workflow. It uses local `flagguard_test` and clears the `telemetry-test` flag, measurement windows and audit records.

## Simulate a failure and test emergency mode

Use a disposable local ShopFlow workspace. The simulator saves real telemetry and can trip a flag. Emergency mode affects all users of non-critical flags, including users on allow lists. Critical flags still follow their own guardrails.

Open [Live traffic](http://localhost:5173/traffic) and choose an ACTIVE, WARNING or CANARY flag. Select normal traffic, a bad deployment, a shared outage or a low sample, then choose 1–5 batches. Only **Run simulation** sends traffic. The server stops early if the flag trips. Each saved batch shows the server verdict, measurements, breach count and resulting state.

If a run is interrupted, earlier batches may already be saved. Check **Flag details** before running again. **Refresh flag** reads current state without resending traffic. Leaving the page does not cancel a submitted run. Preview as User remains read-only.

Start with a healthy ACTIVE checkout and emergency mode off. Check the workspace totals by state and criticality, including archived flags. Then toggle emergency mode and simulate three consecutive regressions.

```powershell
$api = "http://127.0.0.1:5000/api"
Invoke-RestMethod "$api/workspace"
Invoke-RestMethod -Method Patch "$api/workspace/emergency" -ContentType "application/json" -Body '{"enabled":true,"actor":"dev","reason":"ShopFlow drill"}'
Invoke-RestMethod -Method Patch "$api/workspace/emergency" -ContentType "application/json" -Body '{"enabled":false,"actor":"dev","reason":"Drill complete"}'
$run = Invoke-RestMethod -Method Post "$api/simulator/new-checkout-flow/run" -ContentType "application/json" -Body '{"scenario":"bad_deploy","batches":3}'
$run.results | Select-Object verdict,state
Invoke-RestMethod "$api/telemetry/new-checkout-flow"
```

Expect WARNING, WARNING, then TRIPPED. The simulator stops at a trip. Choose 1–5 batches (default 1). Other scenarios are `normal`, `low_sample` and `shared_outage`. If a run returns HTTP 409 with `SIMULATION_CONFLICT`, the returned batches were already saved. Check history before retrying.

### Restore the ShopFlow demo

In Control Overview or Live traffic, choose **Reset demo**, enter the actor and type `RESET_SHOPFLOW`. Confirm only in a disposable workspace. If an interrupted reset blocks normal reads, the confirmation remains available from the load error screen.

**Reset replaces edits, telemetry and audit history for seeded flag keys.** It restores the demo workspace settings and disables emergency mode. Custom flags and their history survive. To keep your edits, use the manual canary recovery steps above instead.

```powershell
Invoke-RestMethod -Method Post "$api/workspace/reset" -ContentType "application/json" -Body '{"actor":"dev","confirm":"RESET_SHOPFLOW"}'
```

Production rejects reset with HTTP 403. If reset is interrupted, workspace requests return HTTP 503 until you repeat the confirmed reset successfully.

## Checks and limits

Run the release checks from the repository root in order. Stop on failure and record skipped tests separately. The last three commands require a disposable local MongoDB database named `flagguard_test`. Integration tests clear fixture records and run sequentially to avoid overlapping cleanup.

| Step | Command | What to verify |
| --- | --- | --- |
| 1 | `npm test -w client` | UI workflows pass with mocked HTTP requests |
| 2 | `npm run build` | Vite produces the production client |
| 3 | `npm test -w server -- tests/unit` | Isolated domain and service tests pass |
| 4 | `npm test -w server -- tests/integration/flags.test.js` | Flag management and overview queries pass against MongoDB |
| 5 | `npm test -w server -- tests/integration/audit.test.js` | Audit filters, pagination and correlation pass against MongoDB |
| 6 | `npm test -w server` | The complete backend suite passes |

For a separate browser check, open the seeded demo at narrow and wide widths. Navigate from Control Overview to Flag Detail with the keyboard, open and cancel an editor, compare chart values with the measurements table in Live traffic, and check the filtered audit export. Record browser results separately from automated tests.

This single-workspace demo has no authentication, SSO or role-based access controls. Preview is read-only. Telemetry comes from REST submissions and simulations. Live APM connectors and multi-region synchronization are outside this demo. Hosting the client requires an index.html fallback for direct links.

## CodeZero implementation notes

| Task | How CodeZero helped | Independent check | Outcome |
| --- | --- | --- | --- |
| Targeting | Added rule ordering and typed JSON inputs | Client tests compared submitted rule IDs and mixed values and tried unsafe paths | Reordering preserved types and unsafe paths were rejected |
| Workspace recovery | Added confirmation and a reset path during interrupted reads | Mocked invalid confirmation, success and HTTP 403, 409 and 503 | Invalid confirmation sent no request and the UI surfaced server errors |
| Audit correlation | Added references to earlier changes | Server unit tests checked unrelated flags, missing evidence and later changes | Only eligible recorded changes were linked in the unit fixtures |
| Incident export | Added filtered downloads | Client tests simulated multiple pages, repeated cursors, cancellation and private snapshot fields | The export followed valid cursors and excluded raw snapshots |
