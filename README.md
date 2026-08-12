# Lumen Studio

An independent AI video studio: describe a scene, choose the look, and generate
it. Real backend, real authentication, real database, real generation pipeline,
persistent video storage and full generation history.

The application is provider-agnostic by design. Swapping the AI backend — fal,
Replicate, Runway, Luma, or your own endpoint — is a change to environment
variables, not a rewrite.

---

## Quick start

Requires Node 20+ and the Netlify CLI. The database is provisioned
automatically — there is no connection string to create or configure.

```bash
npm install
cp .env.example .env      # then set AUTH_SECRET and a video provider
netlify dev               # provisions the database, then serves on :3000
```

`netlify dev` is what wires up Netlify Database locally and applies the
migrations in `netlify/database/migrations/`. Plain `npm run dev` works for UI
work but has no database connection.

Visit **`/setup`** at any time — it reports exactly which services are
connected and which environment variables are still missing.

Create an account at `/signup` — new accounts receive 120 credits. Or seed a
demo login:

```bash
npm run db:seed           # demo@lumen.studio / demo-password-123
```

### Choosing a video provider

`VIDEO_PROVIDER` is **required** and has no default. If it is unset, generation
is refused with a message naming the variables to set — the app will not quietly
fall back to the simulator and present sample footage as your generated video.

Setting `VIDEO_PROVIDER=mock` selects the **development provider**, which
simulates the full pipeline (queue → progress → completion → storage) and
returns a bundled CC0 sample clip. It calls no AI model and costs nothing. It is
labelled as simulated everywhere it appears, and is the recommended way to
verify a deployment before paying for an API.

To exercise the failure path, include `trigger-failure` anywhere in a prompt.

---

## Stack and why

| Concern | Choice | Rationale |
|---|---|---|
| Framework | Next.js 15 (App Router), React 19, TypeScript strict | One deployable unit for UI, API routes and webhooks; secrets stay server-side by construction |
| Styling | Tailwind CSS v4 with a token-based design system | Every colour, radius and easing is a token in `globals.css`; components never hard-code values |
| Database | Netlify Database (managed Postgres) + Drizzle ORM | Provisioned and connected by the platform, with an isolated branch per deploy preview. No connection string to manage, and no native query-engine binary to bundle into a function |
| Auth | Database-backed sessions, bcrypt, httpOnly cookies | ~200 auditable lines, no third-party account required, no beta dependencies |
| Jobs | Job records + client polling + provider webhooks + a stale-job reaper | No Redis or worker process; nothing can get permanently stuck |
| Storage | Driver interface: local disk (dev) or any S3-compatible bucket | Generated videos are copied into our own storage, because provider URLs expire |

---

## Deploying to Netlify

The repository contains a `netlify.toml` that is already correct. Connect the
GitHub repo to Netlify and set the environment variables below.

**Build command** (already set by `netlify.toml`):

```
next build
```

There is no database step: Netlify applies `netlify/database/migrations/`
itself — on production immediately before publishing, and on each deploy
preview against that branch's own copy of the data.

**Publish directory**: `.next`

**Required Netlify settings**

| Setting | Value |
|---|---|
| Build command | `next build` |
| Publish directory | `.next` |
| Node version | 20 (set via `NODE_VERSION` in `netlify.toml`) |
| Plugin | `@netlify/plugin-nextjs` (declared in `netlify.toml`) |

Do **not** add a catch-all redirect such as `/* → /index.html`. The Next.js
runtime plugin generates the routing table, and a manual catch-all would shadow
it and break every API route.

### Required environment variables

Set these in **Site configuration → Environment variables**, then redeploy
(environment changes do not apply to an existing deploy).

| Variable | Required | Purpose |
|---|---|---|
| *(database)* | **No** | Nothing to set. Netlify Database is provisioned automatically and `@netlify/database` resolves the connection for each environment. |
| `AUTH_SECRET` | **Yes** | Signs session metadata. Minimum 24 characters. |
| `VIDEO_PROVIDER` | **Yes** | `fal`, `replicate`, `runway`, `luma`, `custom`, or `mock`. |
| Provider API key | **Yes** | The key matching `VIDEO_PROVIDER` — see the table below. |
| `STORAGE_DRIVER` | **Yes** | Must be `s3` on Netlify. Local disk is rejected because it is discarded between requests. |
| `S3_BUCKET` | **Yes** | Bucket name. |
| `S3_ACCESS_KEY_ID` | **Yes** | Access key. |
| `S3_SECRET_ACCESS_KEY` | **Yes** | Secret key. |
| `S3_ENDPOINT` | For R2/Supabase | e.g. `https://<account>.r2.cloudflarestorage.com`. Omit for AWS S3. |
| `S3_REGION` | Optional | Defaults to `auto`. |
| `APP_URL` | Optional | Netlify's own `URL` is used automatically. |

Provider keys: `FAL_API_KEY`, `REPLICATE_API_TOKEN`, `RUNWAY_API_KEY`,
`LUMA_API_KEY`, or `CUSTOM_VIDEO_API_URL`.

Secrets are read only in server modules and are never sent to the browser;
there are no `NEXT_PUBLIC_*` variables in this project.

### After deploying

Open `/setup` (or `/api/health`) on the deployed site. It lists every required
service with a pass/fail state and names the exact variables still missing.
`/api/health` returns HTTP 200 when ready and 503 when not, so it also works as
an uptime check.

### Why object storage is mandatory in production

Generated videos are copied out of the provider (whose URLs expire) into your
own bucket. Playback and download then **redirect to a short-lived signed URL**
rather than streaming bytes through a function — a serverless response is capped
at a few megabytes, so proxying a video would fail. Authorization is still
checked on every request before a signed URL is issued.

---

## Architecture

```
db/
  schema.ts          Drizzle schema — the single definition of every table
netlify/
  database/
    migrations/      SQL applied automatically by Netlify on deploy
src/
  app/
    (auth)/            sign in, sign up, forgot / reset password
    (app)/             dashboard, create, videos, favorites, settings
    api/
      auth/            signup, signin, signout, request-reset, reset
      generations/     create, list, detail, cancel, favorite, active (polling)
      webhooks/[provider]   provider callbacks
      files/[...key]   authorized delivery: signed-URL redirect (s3) or
                       ranged streaming (local disk)
      uploads/         reference image upload
      health/          deployment configuration report
      me, settings, account
  components/
    ui/                design-system primitives (Button, Field, Modal, …)
    shell/             sidebar, mobile tab bar
    workspace/         the generation workspace
    video/             preview surface, card, full-screen viewer
    library/           searchable/filterable library
  lib/
    domain/            options and pricing — the single source of truth
    providers/         VideoProvider interface + one folder per adapter
    generation/        the generation service (the heart of the app)
    storage/           storage drivers
    auth/, api/, validation/
```

### The provider abstraction

Every backend implements one interface (`src/lib/providers/types.ts`):

```ts
interface VideoProvider {
  id: string;
  displayName: string;
  capabilities: ProviderCapabilities;
  isConfigured(): boolean;
  generateVideo(request): Promise<ProviderJobHandle>;
  getGenerationStatus(job): Promise<ProviderStatusResult>;
  getGeneratedVideo(job): Promise<{ url; contentType } | null>;
  cancelGeneration(job): Promise<void>;
  verifyWebhook?(input): Promise<WebhookVerification>;
  parseWebhook?(input): Promise<ProviderStatusResult & { providerJobId }>;
}
```

Adding a provider is: write an adapter in `src/lib/providers/<name>/`, add one
line to the registry in `src/lib/providers/registry.ts`. No API route, service
or component changes. `capabilities` drives the UI — unsupported options are
labelled automatically.

Shipped adapters:

| Provider | Text→video | Image→video | Webhooks | Notes |
|---|---|---|---|---|
| `mock` | ✅ | ✅ | — | Development simulation, no AI, no cost |
| `fal` | ✅ | ✅ | ✅ | Queue API; model slugs are env-configurable per tier |
| `replicate` | ✅ | ✅ | ✅ | HMAC webhook verification (standard-webhooks) |
| `runway` | ✅ | ✅ | — | Polling; ratios mapped to Runway's pixel pairs |
| `luma` | ✅ | ✅ | ✅ | Image-to-video via `keyframes.frame0` |
| `custom` | ✅ | ✅ | — | Your own endpoint; contract in `providers/custom/index.ts` |

Video-to-video is not implemented by any adapter — the capability flag and
interface seam exist so it can be added without restructuring.

There is deliberately **no standalone Kling or Veo adapter**: they have no clean
public direct API, and both are reachable today through `fal` and `replicate` as
model IDs. Adding an adapter that could not actually be called would be
dishonest architecture.

### Generation flow

1. Validate the request (zod) and authenticate the session.
2. Resolve the provider; reject unconfigured backends *before* charging.
3. In one transaction: reserve credits and create the generation + job rows.
4. Dispatch to the provider; store the provider job id.
5. Track status by polling `/api/generations/active`, and via webhooks where the
   provider supports them.
6. On success: **download the video into our own storage**, then mark completed
   and capture the reserved credits.
7. On failure, cancellation or timeout: record the reason and refund the
   reservation.

Credit settlement is guarded by a conditional `updateMany` on a `creditsSettled`
flag, so a webhook and a poll racing each other cannot double-charge or
double-refund. Every job carries a hard deadline; a reaper runs opportunistically
on list and status requests, so a generation cannot sit `QUEUED` forever even if
the process that created it died.

---

## Security

- Sessions are random 256-bit tokens; only the SHA-256 hash is stored, so a
  database leak yields no usable sessions.
- Passwords: bcrypt, cost 12. Sign-in burns equivalent time for unknown accounts
  so timing does not reveal whether an email is registered.
- Password reset: hashed single-use tokens, 30-minute expiry, and every existing
  session is invalidated on use. The request endpoint answers identically
  whether or not the account exists.
- Every object read is authorized against a `StoredAsset` ownership record — not
  against the shape of the path. Cross-user reads return 403.
- Uploads are validated by **magic bytes**, not the client-supplied MIME type,
  with a 10 MB cap.
- Credits, permissions and costs are computed server-side from the database. No
  client value is trusted.
- Rate limits on sign-in (per IP *and* per account), sign-up, password reset,
  generation, upload and mutations.
- Webhooks require an unguessable per-job token in the callback URL, plus the
  provider's own signature verification where one exists (HMAC-SHA256 for
  Replicate, with a five-minute replay window).
- Provider API keys are read only in server modules and never serialized to the
  client.

---

## Mobile

Built mobile-first, and verified at iPhone viewport size:

- Bottom tab bar with `env(safe-area-inset-bottom)` padding.
- The Generate button is pinned above the tab bar — reachable one-handed.
- All tap targets are ≥ 44 px; inputs use 16 px text so iOS does not zoom on
  focus.
- Video previews are `muted` + `playsInline` with a `#t=0.1` media fragment, the
  combination iOS Safari needs to paint a first frame and allow inline playback.
- The file route implements HTTP range requests (206 Partial Content) — iOS will
  not play video from a source that cannot serve partial content.
- Polling pauses when the tab is hidden.
- Zoom is not disabled.

---

## Storage notes

The local driver is the zero-config default. Files live outside `public/` and
are streamed only through the authorized `/api/files` route.

**Image-to-video with a remote provider requires S3-compatible storage**
(`STORAGE_DRIVER=s3`), because the provider must fetch the reference image over
the internet. The local driver refuses to mint public URLs, and the app returns
a clear error explaining this rather than sending a URL the provider cannot
fetch.

---

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm start` | Serve the production build |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run db:seed` | Create the demo account (run under `netlify dev`) |
| `npm run db:seed` | Create the demo account |

---

## What is intentionally not built

- **Payments.** The credit ledger, balance model and reservation lifecycle are
  in place, and `CreditLedgerEntry` is the natural seam for Stripe. No checkout
  is wired up until generation runs against a real provider.
- **Email delivery.** The mailer has a transport interface; the default writes to
  the server console and says plainly that nothing was sent. Swap in Resend/SES
  via `setMailTransport`.
- **Video-to-video.** Interface seam only, as described above.

## Attribution

The sample clips in `public/samples/` used by the development provider are CC0.
