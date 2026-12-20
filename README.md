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

The read-only dashboard uses `GET /api/workspace` and `GET /api/flags?view=overview`. The optional view adds criticality, configured rollout, canary stage when present and a stale indicator for flags at full rollout for at least 30 days. Configured rollout does not measure actual exposure. The default flag list still returns key, name and state.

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

## Inspect audit history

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

**Reset replaces edits, telemetry and audit history for seeded flag keys.** It restores the demo workspace settings and disables emergency mode. Custom flags and their history survive. To keep your edits, use the manual canary recovery steps above instead.

```powershell
Invoke-RestMethod -Method Post "$api/workspace/reset" -ContentType "application/json" -Body '{"actor":"dev","confirm":"RESET_SHOPFLOW"}'
```

Production rejects reset with HTTP 403. If reset is interrupted, workspace requests return HTTP 503 until you repeat the confirmed reset successfully.

## Checks and limits

Run `npm test -w client` for UI tests and `npm run build` for the production client. Run `npm test -w server -- tests/integration/flags.test.js` for the management workflow or `npm test -w server` for all backend checks. Use a disposable local MongoDB database named `flagguard_test`. Tests clear flags, workspaces and audit records for the management fixtures. Server test files run sequentially to avoid overlapping cleanup.

This unauthenticated demo is for local development with one workspace. Preview is read-only. It does not generate traffic or modify flags. Production hosting of the client needs an index.html fallback for /simulator.
