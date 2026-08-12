"use client";
import Link from "next/link";

import { useEffect, useMemo, useState } from "react";
import { useSession } from "@/components/session/SessionProvider";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Feedback";
import { TextArea } from "@/components/ui/Field";
import { Badge } from "@/components/ui/Status";
import { useToast } from "@/components/ui/Toast";
import { IconBolt, IconFilm, IconSparkle } from "@/components/ui/icons";
import { VideoCard } from "@/components/video/VideoCard";
import { VideoViewer } from "@/components/video/VideoViewer";
import { QueuePanel } from "@/components/workspace/QueuePanel";
import { ReferenceImage } from "@/components/workspace/ReferenceImage";
import { SettingsPanel } from "@/components/workspace/SettingsPanel";
import { useActiveGenerations } from "@/hooks/useActiveGenerations";
import { useGenerationActions } from "@/hooks/useGenerationActions";
import {
  useWorkspaceState,
  type WorkspaceSeed,
} from "@/hooks/useWorkspaceState";
import { ApiClientError, api, type GenerationDto } from "@/lib/client/api";
import { computeCost } from "@/lib/domain/pricing";

/**
 * The generation workspace.
 *
 * Layout is a two-column split on desktop (controls left, live results right)
 * that collapses to a single scrolling column on phones, with the generate
 * action pinned above the tab bar so it is always in thumb reach.
 */
export function CreateWorkspace({
  seed,
  recent,
  running,
}: {
  seed?: WorkspaceSeed;
  recent: GenerationDto[];
  running: GenerationDto[];
}) {
  const { settings, providers, pricing, credits, refresh } = useSession();
  const toast = useToast();
  const { state, update, clearLineage } = useWorkspaceState(settings, seed);

  const [results, setResults] = useState<GenerationDto[]>(recent);
  const [viewing, setViewing] = useState<GenerationDto | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<{
    message: string;
    configuration: boolean;
  } | null>(null);

  const queue = useActiveGenerations(running);

  // Finished jobs move from the queue into the results strip.
  const { justFinished, dropFinished } = queue;
  useEffect(() => {
    if (justFinished.length === 0) return;
    setResults((prev) => [
      ...justFinished,
      ...prev.filter((item) => !justFinished.some((f) => f.id === item.id)),
    ]);
    dropFinished();
  }, [justFinished, dropFinished]);

  const actions = useGenerationActions({
    onOpen: setViewing,
    onChanged: (generation) => {
      setResults((prev) =>
        prev.map((item) => (item.id === generation.id ? generation : item)),
      );
      setViewing((prev) => (prev?.id === generation.id ? generation : prev));
      if (generation.status !== "QUEUED" && generation.status !== "PROCESSING") {
        queue.remove(generation.id);
        setResults((prev) =>
          prev.some((item) => item.id === generation.id)
            ? prev
            : [generation, ...prev],
        );
      }
    },
    onRemoved: (id) => {
      setResults((prev) => prev.filter((item) => item.id !== id));
      queue.remove(id);
      setViewing((prev) => (prev?.id === id ? null : prev));
    },
  });

  const activeProvider = useMemo(() => {
    const id = state.provider ?? providers.find((p) => p.isDefault)?.id;
    return providers.find((provider) => provider.id === id);
  }, [providers, state.provider]);

  const cost = computeCost(pricing, {
    model: state.model,
    resolution: state.resolution,
    duration: state.duration,
  });

  const affordable = credits.available >= cost;
  const promptReady = state.prompt.trim().length >= 3;
  // No configured backend means generation cannot run at all. Block submission
  // up front and say why, rather than letting the click fail server-side.
  const providerReady = Boolean(activeProvider?.configured);
  const canGenerate = promptReady && affordable && providerReady;

  const submit = async () => {
    if (!promptReady) {
      toast.push("Add a prompt describing your video.", "error");
      return;
    }
    setSubmitting(true);
    try {
      setFailure(null);
      const result = await api.createGeneration({
        prompt: state.prompt.trim(),
        negativePrompt: state.negativePrompt.trim() || null,
        model: state.model,
        aspectRatio: state.aspectRatio,
        duration: state.duration,
        resolution: state.resolution,
        style: state.style,
        cameraMovement: state.cameraMovement,
        seed: state.seed,
        provider: state.provider,
        inputImage: state.inputImageKey,
        parentId: state.parentId,
        derivedAs: state.derivedAs,
      });

      queue.track(result.generation);
      clearLineage();
      await refresh();
      toast.push("Generation started.", "success");
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not start generation.";
      // Configuration problems persist until fixed, so they get a banner that
      // stays on screen rather than a toast that disappears in four seconds.
      const isConfig =
        error instanceof ApiClientError &&
        error.code === "configuration_required";
      setFailure({ message, configuration: isConfig });
      toast.push(message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-5 sm:px-6 lg:px-8 lg:py-8">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Create
          </h1>
          <p className="mt-1 text-sm text-ink-dim">
            Describe a scene, choose the look, and generate it.
          </p>
        </div>
        {state.derivedAs ? (
          <Badge className="border-iris/30 bg-iris/10 text-iris-bright">
            {state.derivedAs === "REMIX"
              ? "Remixing a previous generation"
              : "Creating a variation"}
          </Badge>
        ) : null}
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_420px]">
        {/* Controls */}
        <div className="panel flex flex-col gap-5 p-4 sm:p-5">
          <TextArea
            label="Prompt"
            rows={5}
            value={state.prompt}
            onChange={(e) => update("prompt", e.target.value)}
            placeholder="Describe the video you want to create…"
            maxLength={2000}
            disabled={submitting}
          />

          <div className="grid gap-4 sm:grid-cols-[200px_minmax(0,1fr)] sm:items-start">
            <ReferenceImage
              imageUrl={state.inputImageUrl}
              onUploaded={(key, url) => {
                update("inputImageKey", key);
                update("inputImageUrl", url);
              }}
              onCleared={() => {
                update("inputImageKey", null);
                update("inputImageUrl", null);
              }}
              disabled={submitting}
            />
            <p className="text-xs leading-relaxed text-ink-faint">
              Add a reference image to guide composition and colour
              (image-to-video). Leave it empty for pure text-to-video.
            </p>
          </div>

          <SettingsPanel
            state={state}
            update={update}
            providers={providers}
            activeProvider={activeProvider}
            disabled={submitting}
          />
        </div>

        {/* Live column */}
        <div className="flex flex-col gap-5">
          <div className="panel flex flex-col gap-3 p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-[0.09em] text-ink-faint">
                Cost
              </span>
              <span className="inline-flex items-center gap-1.5 text-sm">
                <IconBolt className="size-4 text-iris-bright" />
                <span className="font-semibold tabular-nums">{cost}</span>
                <span className="text-ink-faint">credits</span>
              </span>
            </div>
            <p className="text-xs text-ink-faint">
              {activeProvider
                ? `Runs on ${activeProvider.displayName}.`
                : "No AI video provider is configured on this deployment."}
              {activeProvider?.simulated
                ? " This is the development provider — it replays a bundled sample clip and does not generate video with AI."
                : ""}
            </p>

            {!providerReady ? (
              <div className="rounded-lg border border-danger/30 bg-danger/8 px-3 py-2.5 text-xs leading-relaxed text-danger">
                <p className="font-medium">Generation is unavailable.</p>
                <p className="mt-1">
                  Set <code className="rounded bg-white/10 px-1">VIDEO_PROVIDER</code>{" "}
                  and the matching API key in your hosting environment.
                </p>
                <Link href="/setup" className="mt-1.5 inline-block underline">
                  Check deployment status
                </Link>
              </div>
            ) : null}

            {failure && providerReady ? (
              <div className="rounded-lg border border-danger/30 bg-danger/8 px-3 py-2.5 text-xs leading-relaxed text-danger">
                {failure.message}
                {failure.configuration ? (
                  <Link href="/setup" className="mt-1.5 block underline">
                    Check deployment status
                  </Link>
                ) : null}
              </div>
            ) : null}

            {!affordable && providerReady ? (
              <p className="rounded-lg border border-warn/30 bg-warn/8 px-3 py-2 text-xs text-warn">
                You need {cost - credits.available} more credits for these
                settings.
              </p>
            ) : null}

            <Button
              variant="primary"
              size="lg"
              fullWidth
              loading={submitting}
              disabled={!canGenerate}
              onClick={submit}
              icon={<IconSparkle className="size-4.5" />}
              className="hidden lg:inline-flex"
            >
              {submitting ? "Starting…" : "Generate"}
            </Button>
          </div>

          <QueuePanel generations={queue.active} onCancel={actions.onCancel!} />

          <section className="flex flex-col gap-2.5">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-ink-faint">
              Recent
            </h2>
            {results.length === 0 ? (
              <EmptyState
                title="Nothing generated yet"
                description="Your finished videos appear here the moment they're ready."
                icon={<IconFilm />}
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
                {results.slice(0, 6).map((generation) => (
                  <VideoCard
                    key={generation.id}
                    generation={generation}
                    actions={actions}
                    autoplay={settings.autoplayPreviews}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Mobile generate bar — sits above the tab bar, always reachable. */}
      <div
        className="fixed inset-x-0 bottom-0 z-40 border-t border-white/8 bg-void/92 px-4 py-3 backdrop-blur-xl lg:hidden"
        style={{ bottom: `calc(3.75rem + var(--safe-b))` }}
      >
        <Button
          variant="primary"
          size="lg"
          fullWidth
          loading={submitting}
          disabled={!canGenerate}
          onClick={submit}
          icon={<IconSparkle className="size-4.5" />}
        >
          {providerReady
            ? submitting
              ? "Starting…"
              : `Generate · ${cost} credits`
            : "Generation unavailable"}
        </Button>
      </div>
      <div className="h-20 lg:hidden" />

      <VideoViewer
        generation={viewing}
        actions={actions}
        onClose={() => setViewing(null)}
      />
    </div>
  );
}
