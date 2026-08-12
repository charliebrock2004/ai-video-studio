"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSession } from "@/components/session/SessionProvider";
import { Button } from "@/components/ui/Button";
import { EmptyState, Skeleton } from "@/components/ui/Feedback";
import { Select } from "@/components/ui/Field";
import { IconFilm, IconSearch } from "@/components/ui/icons";
import { VideoCard } from "@/components/video/VideoCard";
import { VideoViewer } from "@/components/video/VideoViewer";
import { useGenerationActions } from "@/hooks/useGenerationActions";
import { api, type GenerationDto } from "@/lib/client/api";
import {
  ASPECT_RATIOS,
  GENERATION_STATUSES,
  MODEL_TIER_META,
} from "@/lib/domain/options";

export interface LibraryFilters {
  q: string;
  status: string;
  model: string;
  aspectRatio: string;
  since: string;
  sort: string;
}

const EMPTY_FILTERS: LibraryFilters = {
  q: "",
  status: "",
  model: "",
  aspectRatio: "",
  since: "all",
  sort: "newest",
};

/**
 * The video library. Used by both /videos and /favorites — the only difference
 * is the `favoritesOnly` flag, which the server applies to the query.
 */
export function LibraryView({
  initial,
  initialCursor,
  favoritesOnly = false,
  title,
  description,
}: {
  initial: GenerationDto[];
  initialCursor: string | null;
  favoritesOnly?: boolean;
  title: string;
  description: string;
}) {
  const { settings } = useSession();
  const [items, setItems] = useState<GenerationDto[]>(initial);
  const [cursor, setCursor] = useState<string | null>(initialCursor);
  const [filters, setFilters] = useState<LibraryFilters>(EMPTY_FILTERS);
  const [loading, setLoading] = useState(false);
  const [viewing, setViewing] = useState<GenerationDto | null>(null);
  const firstRender = useRef(true);

  const load = useCallback(
    async (nextFilters: LibraryFilters, nextCursor?: string) => {
      setLoading(true);
      try {
        const result = await api.listGenerations({
          ...nextFilters,
          favorites: favoritesOnly || undefined,
          cursor: nextCursor,
        });
        setItems((prev) =>
          nextCursor ? [...prev, ...result.generations] : result.generations,
        );
        setCursor(result.nextCursor);
      } finally {
        setLoading(false);
      }
    },
    [favoritesOnly],
  );

  // Debounce so typing in search does not fire a request per keystroke.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const timer = setTimeout(() => void load(filters), 300);
    return () => clearTimeout(timer);
  }, [filters, load]);

  const actions = useGenerationActions({
    onOpen: setViewing,
    onChanged: (generation) => {
      setItems((prev) =>
        prev.map((item) => (item.id === generation.id ? generation : item)),
      );
      setViewing((prev) => (prev?.id === generation.id ? generation : prev));
    },
    onRemoved: (id) => {
      setItems((prev) => prev.filter((item) => item.id !== id));
      setViewing((prev) => (prev?.id === id ? null : prev));
    },
  });

  const set = <K extends keyof LibraryFilters>(
    key: K,
    value: LibraryFilters[K],
  ) => setFilters((prev) => ({ ...prev, [key]: value }));

  const filtered = favoritesOnly ? items.filter((item) => item.favorite) : items;

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-5 sm:px-6 lg:px-8 lg:py-8">
      <header className="mb-5">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {title}
        </h1>
        <p className="mt-1 text-sm text-ink-dim">{description}</p>
      </header>

      <div className="mb-5 flex flex-col gap-3">
        <div className="relative">
          <IconSearch className="pointer-events-none absolute left-3.5 top-1/2 size-4.5 -translate-y-1/2 text-ink-faint" />
          <input
            value={filters.q}
            onChange={(e) => set("q", e.target.value)}
            placeholder="Search your prompts…"
            aria-label="Search generations"
            className="ring-focus h-12 w-full rounded-xl border border-white/10 bg-surface-2/70 pl-11 pr-4 text-[16px] text-ink placeholder:text-ink-faint transition-colors hover:border-white/16 focus:border-iris/60 sm:text-sm"
          />
        </div>

        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-4 sm:px-0 lg:grid-cols-5">
          <FilterSelect
            label="Status"
            value={filters.status}
            onChange={(v) => set("status", v)}
            options={[
              { value: "", label: "Any status" },
              ...GENERATION_STATUSES.map((s) => ({
                value: s,
                label: s.charAt(0) + s.slice(1).toLowerCase(),
              })),
            ]}
          />
          <FilterSelect
            label="Model"
            value={filters.model}
            onChange={(v) => set("model", v)}
            options={[
              { value: "", label: "Any model" },
              ...MODEL_TIER_META.map((m) => ({ value: m.value, label: m.label })),
            ]}
          />
          <FilterSelect
            label="Ratio"
            value={filters.aspectRatio}
            onChange={(v) => set("aspectRatio", v)}
            options={[
              { value: "", label: "Any ratio" },
              ...ASPECT_RATIOS.map((r) => ({ value: r, label: r })),
            ]}
          />
          <FilterSelect
            label="Date"
            value={filters.since}
            onChange={(v) => set("since", v)}
            options={[
              { value: "all", label: "All time" },
              { value: "24h", label: "Last 24 hours" },
              { value: "7d", label: "Last 7 days" },
              { value: "30d", label: "Last 30 days" },
            ]}
          />
          <FilterSelect
            label="Sort"
            value={filters.sort}
            onChange={(v) => set("sort", v)}
            options={[
              { value: "newest", label: "Newest first" },
              { value: "oldest", label: "Oldest first" },
            ]}
          />
        </div>
      </div>

      {loading && filtered.length === 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, index) => (
            <Skeleton key={index} className="aspect-video" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title={favoritesOnly ? "No favourites yet" : "No videos match"}
          description={
            favoritesOnly
              ? "Tap the heart on any generation to keep it here."
              : "Try a different search or clear the filters."
          }
          icon={<IconFilm />}
          action={
            <Button onClick={() => setFilters(EMPTY_FILTERS)}>
              Clear filters
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filtered.map((generation) => (
              <VideoCard
                key={generation.id}
                generation={generation}
                actions={actions}
                autoplay={settings.autoplayPreviews}
              />
            ))}
          </div>

          {cursor ? (
            <div className="mt-8 flex justify-center">
              <Button
                loading={loading}
                onClick={() => void load(filters, cursor)}
              >
                Load more
              </Button>
            </div>
          ) : null}
        </>
      )}

      <VideoViewer
        generation={viewing}
        actions={actions}
        onClose={() => setViewing(null)}
      />
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <Select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="min-w-[9.5rem] shrink-0 sm:min-w-0"
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </Select>
  );
}
