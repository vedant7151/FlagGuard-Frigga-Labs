# FlagGuard README checklist

Capture the six screenshots below in order. They follow one checkout release from normal operation through a failure and recovery. The extra shots are optional.

## Prepare a disposable demo

- [x] Start local MongoDB. Stop any existing FlagGuard dev server so the browser uses the demo database.
- [x] Open a fresh PowerShell window at the repository root. With dependencies installed, run the following commands in that window. The temporary environment variable overrides the Atlas connection for this session. Use a fresh database name if this one already contains data you need.

  ```powershell
  $env:MONGODB_URI = "mongodb://127.0.0.1:27017/flagguard_screenshots"
  New-Item -ItemType Directory -Force docs/screenshots
  npm run seed
  npm run dev
  ```

- [x] Open [Control overview](http://localhost:5173/overview). Check that emergency mode is off and **New Checkout Flow** is ACTIVE at 40%. Seeding preserves previous edits. If these values differ, use a fresh demo database.
- [x] Use a consistent desktop viewport, ideally 1440 × 900 at 100% zoom. Save PNGs under `docs/screenshots/`. Hide browser tabs, bookmarks, notifications and personal details. Use `demo` as the actor.

## Six screenshots for the README

### 1. Workspace overview

- [x] Save `01-overview.png` from [Control overview](http://localhost:5173/overview). Clear filters and include the workspace totals, flag states and rollout bars. Use this as the opening image.

### 2. Explain a decision

- [x] Open [Preview as User](http://localhost:5173/simulator). Choose `new-checkout-flow`, enter `regular` as User ID, `pro` as Plan and `SG` as Region. Leave custom attributes empty and click **Run preview**.
- [x] Save `02-decision-trace.png` showing the inputs, treatment value and matching rule in the trace.

### 3. Show a real configuration change

- [x] Open [checkout details](http://localhost:5173/flags/new-checkout-flow) and select **Edit targeting**. Add `demo_reviewer` on a new line under **Allowed user IDs**. Keep the existing IDs, rule and 40% rollout.
- [x] Save `03-targeting.png` showing the rollout, overrides and rule. Use a taller viewport if needed.
- [x] Click **Save targeting** and wait for the update. This gives the audit timeline a change to link to the incident.

### 4. Trigger automatic shutdown

- [x] In [Live traffic](http://localhost:5173/traffic), choose `new-checkout-flow`. Run **Normal traffic** for 3 batches to establish a baseline.
- [x] Run **Bad deployment** for 3 batches. Confirm WARNING → WARNING → TRIPPED.
- [x] Save `04-auto-trip.png` with the feature regression verdict, breach count and control vs. treatment charts. Capture this before recovery changes the latest verdict.

### 5. Capture staged recovery

- [x] Reopen [checkout details](http://localhost:5173/flags/new-checkout-flow). Choose **Start canary at 5%**, acknowledge the trip and enter a reason such as `Verify checkout fix`.
- [x] Run **Normal traffic** for 1 batch on the same flag. Return to checkout details and select **Refresh evidence** if needed.
- [x] Save `05-canary.png` with the 5% stage, healthy window count and enabled **Advance to 25%** button.
- [x] Advance to 25%, run another normal batch, then **Promote to active**. Verify the original 40% rollout is restored.

### 6. Explain the incident

- [x] Open [Audit timeline](http://localhost:5173/audit), filter **Flag key** by `new-checkout-flow` and click **Apply filters**. Find the automatic trip and its preceding configuration change.
- [x] Save `06-audit.png` showing the linked change and trip. Include recovery events if they fit without shrinking the text.

## Optional screenshots

- [x] `07-shared-outage.png` — Run one **Shared outage** batch after recovery. Show the shared outage verdict with the flag still ACTIVE.
- [x] `08-mobile.png` — Capture Control overview at 390 × 844. Check the navigation and flag rows for clipping.

## Finish the README and handoff

- [x] Place the overview below the README introduction. Add the remaining images beside the relevant sections using relative paths and descriptive alt text. For example, `![ShopFlow flag states and rollout percentages](docs/screenshots/01-overview.png)`.
- [x] Preview the Markdown. Check image legibility, filename capitalization and links. Keep only screenshots that help explain the workflow. Avoid `client/dist/` because builds replace it. *(Note: links, capitalization, Mermaid structure, and all 8 images verified locally; visually spot-check the rendered Markdown in GitHub/VS Code before committing.)*
- [x] Confirm every screenshot uses demo data and contains no credentials, personal identifiers or private notifications.
- [ ] If you have older OFF flags in your usual workspace, review their audit history before enabling them. Records created before the recovery fix may lack a pause marker. Skip this check if you have no such flags.
- [x] Stop the demo with **Ctrl+C** and close its PowerShell window to discard the temporary database override. The demo database remains local for retakes.
- [ ] Review `git status --short`. Commit the approved images, README and checklist together, then push and check the rendered README on GitHub.
