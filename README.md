# Lumen Studio

An independent AI video studio: describe a scene, choose the look, and generate
it. Real backend, real authentication, real database, real generation pipeline,
persistent video storage and full generation history.

The application is provider-agnostic by design. Swapping the AI backend — fal,
Replicate, Runway, Luma, or your own endpoint — is a change to environment
variables, not a rewrite.

---

## Quick start

```bash
npm install
cp .env.example .env      # defaults work as-is for local development
npm run db:push           # create the SQLite database
npm run dev               # http://localhost:3000
```

Create an account at `/signup` — new accounts receive 120 credits. Or seed a
demo login:

```bash
npm run db:seed           # demo@lumen.studio / demo-password-123
```

Out of the box the app runs on the **development provider**, which simulates the
full pipeline (queue → progress → completion → storage) and returns a bundled
CC0 sample clip. It does not call any AI model and costs nothing. The UI says so
explicitly wherever it is active — the app never presents a simulated result as
a real generation.

To exercise the failure path, include `trigger-failure` anywhere in a prompt.

---

## Stack and why

| Concern | Choice | Rationale |
|---|---|---|
| Framework | Next.js 15 (App Router), React 19, TypeScript strict | One deployable unit for UI, API routes and webhooks; secrets stay server-side by construction |
| Styling | Tailwind CSS v4 with a token-based design system | Every colour, radius and easing is a token in `globals.css`; components never hard-code values |
| Database | Prisma + SQLite (default) → PostgreSQL | `npm run dev` works with zero infrastructure. The schema avoids native enums, arrays and JSON columns, so moving to Postgres is a two-line change |
| Auth | Database-backed sessions, bcrypt, httpOnly cookies | ~200 auditable lines, no third-party account required, no beta dependencies |
| Jobs | Job records + client polling + provider webhooks + a stale-job reaper | No Redis or worker process; nothing can get permanently stuck |
| Storage | Driver interface: local disk (dev) or any S3-compatible bucket | Generated videos are copied into our own storage, because provider URLs expire |

### Switching to PostgreSQL

1. In `prisma/schema.prisma`, change `provider = "sqlite"` to `"postgresql"`.
2. Set `DATABASE_URL` to your connection string.
3. `npm run db:push`.

No application code changes.

---

## Architecture

```
src/
  app/
    (auth)/            sign in, sign up, forgot / reset password
    (app)/             dashboard, create, videos, favorites, settings
    api/
      auth/            signup, signin, signout, request-reset, reset
      generations/     create, list, detail, cancel, favorite, active (polling)
      webhooks/[provider]   provider callbacks
      files/[...key]   authorized object streaming (with HTTP range support)
      uploads/         reference image upload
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
| `npm run build` | Production build (runs `prisma generate`) |
| `npm start` | Serve the production build |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run db:push` | Sync the schema to the database |
| `npm run db:studio` | Prisma Studio |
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
