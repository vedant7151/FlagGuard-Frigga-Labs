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

## Checks and limits

Run `npm test -w client` for UI tests and `npm run build` for the production client. The full `npm test` suite requires local MongoDB and clears the flags and workspaces collections in `flagguard_test`. Use a disposable test database.

This unauthenticated demo is for local development with one workspace. Preview is read-only. It does not generate traffic or modify flags. Production hosting of the client needs an index.html fallback for /simulator.
