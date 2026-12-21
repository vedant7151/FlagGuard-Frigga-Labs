# FlagGuard

[**Try the live demo on Vercel**](https://flag-guard-frigga-labs.vercel.app/) · [Run locally](#run-locally) · [Screenshots](#screenshots) · [Development with Code0](#development-with-code0)

FlagGuard lets you release a feature to a small group of users and automatically switch back to the old version if the new one starts failing.

Imagine an online store testing a faster checkout. A **feature flag** is a setting that decides who sees the new checkout. With FlagGuard, the team can change that setting without deploying new code. They can also see why a particular customer got one version or the other.

![FlagGuard dashboard showing which features are active and how many users can see them](docs/screenshots/01-overview.png)

## Try the demo

**ShopFlow Storefront** is the fictional online store used in the demo. Its name in the header tells you which workspace you're viewing.

1. Open [Preview as User](https://flag-guard-frigga-labs.vercel.app/simulator) and select `new-checkout-flow`.
2. Enter `regular` for **User ID**, `pro` for **Plan**, and `SG` for **Region**. Leave custom attributes empty.
3. Click **Run preview**. The panel on the right shows the checkout version and each decision that led to it.
4. Change the user ID to `vip_hold_9` and run the preview again.

With the original demo settings, the first user gets the one-page checkout because the store targets Pro customers in Singapore and India. The second user gets the old checkout because the block list takes priority.

Previews are read-only. The live demo uses a shared workspace, so results can change if someone edits a flag. Use a local copy to experiment with failures and resets.

![Preview showing the rule that selected the new checkout for a Pro customer in Singapore](docs/screenshots/02-decision-trace.png)

## What happens when a release goes wrong?

| Step | What FlagGuard does |
| --- | --- |
| Start small | The demo starts with a 40% rollout for users outside specific rules. Each user keeps the same place in the rollout when they return. |
| Compare versions | **Live traffic** shows errors and response times for the old version (control) and the new version (treatment). You can simulate a bad release or an outage that affects both versions. |
| Stop a bad release | If the new checkout crosses the safety limits for three consecutive measurement periods, FlagGuard marks it `TRIPPED` and sends everyone back to the old checkout. |
| Identify a shared outage | If both versions show a similar spike in errors, FlagGuard can report a shared outage and keep the rollout unchanged. |
| Recover gradually | After acknowledging the incident, an operator can try the fix with 5% of users, then 25%, then restore the saved rollout. Each increase requires fresh healthy traffic. A single breach during this trial stops it again. |
| Review the incident | The **Audit timeline** links the shutdown to a relevant earlier change when one is available. You can export a filtered report in Markdown or JSON. |

For a wider incident, **Emergency mode** switches all non-critical flags to their fallback values. Critical features keep their own safety checks.

## Screenshots

<details>
<summary>Choose who gets the new feature</summary>

![Targeting editor with rollout percentage, user lists and rules](docs/screenshots/03-targeting.png)
</details>

<details>
<summary>Compare a bad release with a shared outage</summary>

![Three consecutive failures trigger a shutdown](docs/screenshots/04-auto-trip.png)

![Both versions experience errors during a shared outage](docs/screenshots/07-shared-outage.png)
</details>

<details>
<summary>Restore traffic and review the incident</summary>

![Testing a fix with five percent of users](docs/screenshots/05-canary.png)

![Audit timeline linking a configuration change to a shutdown](docs/screenshots/06-audit.png)
</details>

<details>
<summary>View the dashboard on mobile</summary>

<img src="docs/screenshots/08-mobile.png" width="340" alt="FlagGuard on a mobile screen">
</details>

## How the app works

1. **Frontend** — React, Vite and Tailwind CSS power the dashboard on Vercel. When you run a preview, the browser sends the flag name and user details to the API.
2. **Backend** — Node.js and Express run on Render. Zod validates the request. The server checks safety settings, user lists and targeting rules, then uses the flag key and user ID to assign a stable rollout group when needed.
3. **Database** — Mongoose connects the server to MongoDB Atlas. MongoDB stores flags, workspace settings, traffic measurements and change history.

The API returns both the result and the steps behind it. React displays that response, so the dashboard and API use the same decision logic.

## Run locally

Install Node.js 22.13+ on the 22.x release line or Node.js 24+, npm and MongoDB. Start MongoDB locally or use a MongoDB Atlas connection.

### 1. Install dependencies

Run these commands from a terminal. The root install covers both the frontend and backend.

```sh
git clone https://github.com/vedant7151/FlagGuard-Frigga-Labs.git
cd FlagGuard-Frigga-Labs
npm ci
```

### 2. Configure the app

On a fresh clone, copy the example files. Skip any files you've already configured.

```powershell
Copy-Item server/.env.example server/.env
Copy-Item client/.env.example client/.env
```

On macOS or Linux, replace `Copy-Item` with `cp`.

| File | Setting | Local default |
| --- | --- | --- |
| `server/.env` | `MONGODB_URI` | `mongodb://127.0.0.1:27017/flagguard` |
| `server/.env` | `CLIENT_ORIGIN` | `http://localhost:5173` |
| `server/.env` | `PORT` | `5000` |
| `client/.env` | `VITE_API_BASE_URL` | `http://localhost:5000/api` |

If you use Atlas, put the connection string in `server/.env` only. The browser can read values prefixed with `VITE_`.

### 3. Load the demo and start both servers

```sh
npm run seed
npm run dev
```

Seeding adds missing demo records and preserves existing edits. Open [the local dashboard](http://localhost:5173) or check [API health](http://localhost:5000/api/health). Press Ctrl+C in the terminal to stop both servers.

### 4. Try the API

Open this [sample request](http://localhost:5000/api/evaluate?flag=new-checkout-flow&userId=regular&plan=pro&region=SG) in your browser to see the same decision as the first preview. Both `GET` and `POST` requests to `/api/evaluate` use the same rules.

## Tests and production build

Run these commands from the repository root. The integration tests need local MongoDB and use the separate `flagguard_test` database.

| Command | Purpose |
| --- | --- |
| `npm test` | Run Vitest, Supertest API tests and React Testing Library UI tests. |
| `npm run build` | Build the frontend in `client/dist`. |
| `npm start -w server` | Start the API without watching for file changes. |

## Development with Code0

I used CodeZero (Code0) in VS Code to understand the existing code, plan milestones and track tasks. Codex made the code changes and ran the verification commands.

I followed **Understand → Plan → Build**. I used Chat to review existing changes and Code Graph and Functions to see how the pieces connected. In Planned mode, I answered questions before editing began. I reviewed each phase and its checks in Tasks, ran the tasks in order and inspected the changes in Git Tree.

| Task | How I used Code0 | What the tests checked |
| --- | --- | --- |
| Targeting rules | I planned rule ordering separately from rollout and user list edits. | Moving a rule preserved its ID and data types. Unsafe attribute paths were rejected. |
| Workspace recovery | I planned how to reach the reset form even when the workspace failed to load. | Invalid confirmation blocked the request, and the interface showed server errors. |
| Audit history | I defined how to match a shutdown to an earlier change using the flag and time of the change. | Changes to other flags and changes made after the incident were excluded. |
| Incident exports | I planned Markdown and JSON downloads together and specified which filters and fields to keep. | Downloads handled multiple pages, stopped on repeated page markers and excluded private snapshots. |
