"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { NAV_ITEMS } from "@/components/shell/nav";
import { useSession } from "@/components/session/SessionProvider";
import { IconBolt, IconLogout, IconSparkle } from "@/components/ui/icons";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/cn";

/**
 * Application chrome.
 *
 * Desktop gets a persistent left rail; phones get a fixed bottom tab bar with
 * safe-area padding, which keeps every primary destination inside thumb reach.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, credits } = useSession();
  const [signingOut, setSigningOut] = useState(false);

  const signOut = async () => {
    setSigningOut(true);
    await api.signOut().catch(() => {});
    router.replace("/signin");
    router.refresh();
  };

  return (
    <div className="relative z-10 flex min-h-dvh">
      {/* Desktop rail */}
      <aside className="sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col border-r border-white/6 bg-base/60 px-4 py-6 backdrop-blur-xl lg:flex">
        <Link href="/dashboard" className="mb-8 flex items-center gap-2.5 px-2">
          <span className="grid size-9 place-items-center rounded-xl bg-linear-to-br from-iris to-iris-deep text-white shadow-[0_10px_25px_-12px_rgba(123,108,255,1)]">
            <IconSparkle className="size-4.5" />
          </span>
          <span className="text-[15px] font-semibold tracking-tight">
            Lumen Studio
          </span>
        </Link>

        <nav className="flex flex-1 flex-col gap-1">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.href}
              item={item}
              active={isActive(pathname, item.href)}
            />
          ))}
        </nav>

        <div className="mt-4 space-y-3">
          <CreditCard available={credits.available} reserved={credits.reserved} />
          <div className="flex items-center gap-2 rounded-xl border border-white/8 bg-surface/60 p-2.5">
            <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-iris/15 text-[13px] font-semibold text-iris-bright">
              {(user.name ?? user.email).charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium">
                {user.name ?? "Account"}
              </p>
              <p className="truncate text-[11px] text-ink-faint">{user.email}</p>
            </div>
            <button
              onClick={signOut}
              disabled={signingOut}
              aria-label="Sign out"
              className="ring-focus tap-safe grid size-8 shrink-0 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-white/6 hover:text-ink"
            >
              <IconLogout className="size-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-white/6 bg-void/85 px-4 backdrop-blur-xl lg:hidden">
          <Link href="/dashboard" className="flex items-center gap-2">
            <span className="grid size-7 place-items-center rounded-lg bg-linear-to-br from-iris to-iris-deep text-white">
              <IconSparkle className="size-4" />
            </span>
            <span className="text-sm font-semibold tracking-tight">Lumen</span>
          </Link>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs">
              <IconBolt className="size-3.5 text-iris-bright" />
              <span className="font-medium tabular-nums">{credits.available}</span>
            </span>
            <button
              onClick={signOut}
              disabled={signingOut}
              aria-label="Sign out"
              className="ring-focus tap-safe grid size-9 place-items-center rounded-lg text-ink-faint hover:text-ink"
            >
              <IconLogout className="size-4.5" />
            </button>
          </div>
        </header>

        <main className="flex-1 pb-[calc(4.75rem+var(--safe-b))] lg:pb-0">
          {children}
        </main>
      </div>

      {/* Mobile tab bar */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-white/8 bg-void/92 backdrop-blur-xl lg:hidden"
        style={{ paddingBottom: "var(--safe-b)" }}
      >
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {NAV_ITEMS.filter((item) => item.mobile).map((item) => {
            const active = isActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "tap-safe flex min-h-[3.75rem] flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors",
                  active ? "text-iris-bright" : "text-ink-faint",
                )}
              >
                <Icon className={cn("size-5.5", active && "drop-shadow-[0_0_10px_rgba(123,108,255,0.6)]")} />
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

function NavLink({
  item,
  active,
}: {
  item: (typeof NAV_ITEMS)[number];
  active: boolean;
}) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "tap-safe group relative flex h-11 items-center gap-3 rounded-xl px-3 text-sm transition-all duration-200",
        active
          ? "bg-white/6 font-medium text-ink"
          : "text-ink-dim hover:bg-white/4 hover:text-ink",
      )}
    >
      {active ? (
        <span className="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-r-full bg-iris" />
      ) : null}
      <Icon className={cn("size-5", active && "text-iris-bright")} />
      {item.label}
    </Link>
  );
}

function CreditCard({
  available,
  reserved,
}: {
  available: number;
  reserved: number;
}) {
  return (
    <div className="rounded-xl border border-white/8 bg-linear-to-br from-iris/12 to-transparent p-3.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-[0.09em] text-ink-faint">
          Credits
        </span>
        <IconBolt className="size-4 text-iris-bright" />
      </div>
      <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">
        {available}
      </p>
      {reserved > 0 ? (
        <p className="mt-0.5 text-[11px] text-ink-faint">
          {reserved} reserved by running jobs
        </p>
      ) : null}
      <Link
        href="/settings#credits"
        className="ring-focus tap-safe mt-3 flex h-9 items-center justify-center rounded-[10px] border border-white/12 text-[13px] text-ink-dim transition-colors hover:border-white/25 hover:text-ink"
      >
        Manage credits
      </Link>
    </div>
  );
}

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
