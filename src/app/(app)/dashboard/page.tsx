import Link from "next/link";
import { DashboardRecent } from "@/components/dashboard/DashboardRecent";
import { IconBolt, IconFilm, IconHeart, IconSparkle } from "@/components/ui/icons";
import { getSessionUser } from "@/lib/auth/session";
import { getBalance } from "@/lib/credits";
import { and, count, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { favorites, videoGenerations } from "@/db/schema";
import { toGenerationDto } from "@/lib/generation/serialize";
import { reapStaleGenerations } from "@/lib/generation/service";
import { defaultProviderId, getProvider } from "@/lib/providers/registry";

export const metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await getSessionUser();
  if (!user) return null;

  await reapStaleGenerations(user.id);

  const [balance, totalRows, completedRows, favoriteRows, recent, running] =
    await Promise.all([
      getBalance(user.id),
      db
        .select({ value: count() })
        .from(videoGenerations)
        .where(eq(videoGenerations.userId, user.id)),
      db
        .select({ value: count() })
        .from(videoGenerations)
        .where(
          and(
            eq(videoGenerations.userId, user.id),
            eq(videoGenerations.status, "COMPLETED"),
          ),
        ),
      db
        .select({ value: count() })
        .from(favorites)
        .where(eq(favorites.userId, user.id)),
      db.query.videoGenerations.findMany({
        where: eq(videoGenerations.userId, user.id),
        orderBy: [desc(videoGenerations.createdAt)],
        limit: 8,
        with: { favorite: { columns: { id: true } } },
      }),
      db.query.videoGenerations.findMany({
        where: and(
          eq(videoGenerations.userId, user.id),
          inArray(videoGenerations.status, ["QUEUED", "PROCESSING"]),
        ),
        orderBy: [desc(videoGenerations.createdAt)],
        limit: 6,
        with: { favorite: { columns: { id: true } } },
      }),
    ]);

  const total = totalRows[0]?.value ?? 0;
  const completed = completedRows[0]?.value ?? 0;
  const favoriteCount = favoriteRows[0]?.value ?? 0;

  const providerId = defaultProviderId();
  const provider = providerId ? getProvider(providerId) : null;

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-5 sm:px-6 lg:px-8 lg:py-8">
      <header className="mb-6">
        <p className="text-sm text-ink-dim">
          {greeting()}
          {user.name ? `, ${user.name}` : ""}
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
          Your studio
        </h1>
      </header>

      {/* Primary call to action */}
      <Link
        href="/create"
        className="ring-focus tap-safe group relative mb-6 flex items-center gap-4 overflow-hidden rounded-2xl border border-white/10 bg-linear-to-br from-iris/18 via-surface to-surface p-5 transition-colors hover:border-iris/40 sm:p-6"
      >
        <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-linear-to-br from-iris to-iris-deep text-white shadow-[0_14px_30px_-14px_rgba(123,108,255,1)]">
          <IconSparkle className="size-6" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-medium">Start a new video</span>
          <span className="mt-0.5 block text-sm text-ink-dim">
            Describe a scene and generate it in seconds.
          </span>
        </span>
        <span className="hidden text-sm text-iris-bright transition-transform duration-300 group-hover:translate-x-0.5 sm:block">
          Create →
        </span>
      </Link>

      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Credits" value={balance.available} icon={<IconBolt />} />
        <Stat label="Generations" value={total} icon={<IconFilm />} />
        <Stat label="Completed" value={completed} icon={<IconFilm />} />
        <Stat label="Favourites" value={favoriteCount} icon={<IconHeart />} />
      </div>

      <div
        className={`mb-8 rounded-xl border p-4 text-xs leading-relaxed ${
          provider
            ? "border-white/8 bg-surface/50 text-ink-dim"
            : "border-danger/30 bg-danger/8 text-danger"
        }`}
      >
        {!provider ? (
          <>
            <span className="font-medium">
              No AI video provider is configured.
            </span>{" "}
            Generation is unavailable until you set{" "}
            <code className="rounded bg-white/10 px-1 py-0.5">VIDEO_PROVIDER</code>{" "}
            and the matching API key.{" "}
            <Link href="/setup" className="underline">
              See deployment status
            </Link>
            .
          </>
        ) : (
          <>
            <span className="font-medium text-ink">Active provider:</span>{" "}
            {provider.displayName}
            {provider.id === "mock" ? (
              <>
                {" — "}
                this is the development provider. It simulates the full pipeline
                and returns a bundled sample clip; no AI generation happens and
                nothing is billed. Set{" "}
                <code className="rounded bg-white/6 px-1 py-0.5">
                  VIDEO_PROVIDER
                </code>{" "}
                to a real provider and add its API key to generate actual video.
              </>
            ) : null}
          </>
        )}
      </div>

      <DashboardRecent
        recent={recent.map((row) => toGenerationDto({ ...row, favorite: row.favorite ?? null }))}
        running={running.map((row) => toGenerationDto({ ...row, favorite: row.favorite ?? null }))}
      />
    </div>
  );
}

function Stat({
  label,
  value,
  icon,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
}) {
  return (
    <div className="panel-flat flex flex-col gap-2 p-4">
      <span className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.09em] text-ink-faint">
        {label}
        <span className="text-ink-faint opacity-60">{icon}</span>
      </span>
      <span className="text-2xl font-semibold tabular-nums tracking-tight">
        {value}
      </span>
    </div>
  );
}

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return "Working late";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}
