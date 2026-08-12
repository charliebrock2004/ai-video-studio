"use client";

import { useState } from "react";
import { useSession } from "@/components/session/SessionProvider";
import { Button } from "@/components/ui/Button";
import { Select, TextInput } from "@/components/ui/Field";
import { Badge } from "@/components/ui/Status";
import { useToast } from "@/components/ui/Toast";
import { IconBolt } from "@/components/ui/icons";
import { api, type SettingsDto } from "@/lib/client/api";
import {
  ASPECT_RATIO_META,
  CAMERA_MOVE_META,
  DURATION_META,
  MODEL_TIER_META,
  RESOLUTION_META,
  STYLE_META,
} from "@/lib/domain/options";

export function SettingsView() {
  const { user, settings, providers, credits, pricing, refresh } = useSession();
  const toast = useToast();

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 lg:px-8 lg:py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Settings
        </h1>
        <p className="mt-1 text-sm text-ink-dim">
          Defaults, account and provider configuration.
        </p>
      </header>

      <div className="flex flex-col gap-5">
        <DefaultsSection
          settings={settings}
          onSaved={async () => {
            await refresh();
            toast.push("Defaults saved.", "success");
          }}
        />

        <AccountSection
          email={user.email}
          name={user.name}
          onSaved={async (message) => {
            await refresh();
            toast.push(message, "success");
          }}
        />

        <section id="credits" className="panel p-5 scroll-mt-20">
          <h2 className="text-base font-medium">Credits</h2>
          <div className="mt-4 flex items-baseline gap-2">
            <IconBolt className="size-5 text-iris-bright" />
            <span className="text-3xl font-semibold tabular-nums tracking-tight">
              {credits.available}
            </span>
            <span className="text-sm text-ink-faint">available</span>
          </div>
          {credits.reserved > 0 ? (
            <p className="mt-1 text-xs text-ink-faint">
              {credits.reserved} reserved by running generations.
            </p>
          ) : null}

          <div className="mt-4 space-y-1.5 text-xs text-ink-dim">
            <p>
              Base cost {pricing.base} credits for a{" "}
              {pricing.durationBaseline}s clip, multiplied by model tier and
              quality.
            </p>
            <p className="text-ink-faint">
              Fast ×{pricing.modelMultiplier.fast} · Quality ×
              {pricing.modelMultiplier.quality} · Cinematic ×
              {pricing.modelMultiplier.cinematic}
            </p>
          </div>

          <p className="mt-4 rounded-lg border border-white/8 bg-white/4 px-3 py-2.5 text-xs leading-relaxed text-ink-faint">
            Payments are not enabled in this build. Credit purchasing is
            deliberately left out until the generation pipeline is running
            against a real provider; the ledger and balance model are already in
            place for it.
          </p>
        </section>

        <section className="panel p-5">
          <h2 className="text-base font-medium">Providers</h2>
          <p className="mt-1 text-sm text-ink-dim">
            Configured server-side. API keys never reach the browser.
          </p>
          <ul className="mt-4 flex flex-col gap-2">
            {providers.map((provider) => (
              <li
                key={provider.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/8 bg-surface-2/40 px-3.5 py-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {provider.displayName}
                    {provider.isDefault ? (
                      <Badge className="ml-2 border-iris/30 bg-iris/10 text-iris-bright">
                        default
                      </Badge>
                    ) : null}
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink-faint">
                    {[
                      provider.capabilities.textToVideo && "text-to-video",
                      provider.capabilities.imageToVideo && "image-to-video",
                      provider.capabilities.webhooks && "webhooks",
                      provider.capabilities.seed && "seed",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <Badge
                  className={
                    provider.configured
                      ? "border-ok/30 bg-ok/10 text-ok"
                      : "border-white/10"
                  }
                >
                  {provider.configured ? "configured" : "no API key"}
                </Badge>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

function DefaultsSection({
  settings,
  onSaved,
}: {
  settings: SettingsDto;
  onSaved: () => Promise<void>;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState(settings);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof SettingsDto>(key: K, value: SettingsDto[K]) =>
    setDraft((prev) => ({ ...prev, [key]: value }));

  const save = async () => {
    setSaving(true);
    try {
      await api.updateSettings({
        defaultModel: draft.defaultModel,
        defaultAspectRatio: draft.defaultAspectRatio,
        defaultDuration: draft.defaultDuration,
        defaultResolution: draft.defaultResolution,
        defaultStyle: draft.defaultStyle,
        defaultCamera: draft.defaultCamera,
        autoplayPreviews: draft.autoplayPreviews,
      });
      await onSaved();
    } catch (error) {
      toast.push(
        error instanceof Error ? error.message : "Could not save.",
        "error",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel p-5">
      <h2 className="text-base font-medium">Generation defaults</h2>
      <p className="mt-1 text-sm text-ink-dim">
        Applied every time you open the create workspace.
      </p>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Select
          label="Model"
          value={draft.defaultModel}
          onChange={(e) => set("defaultModel", e.target.value)}
        >
          {MODEL_TIER_META.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </Select>
        <Select
          label="Aspect ratio"
          value={draft.defaultAspectRatio}
          onChange={(e) => set("defaultAspectRatio", e.target.value)}
        >
          {ASPECT_RATIO_META.map((a) => (
            <option key={a.value} value={a.value}>
              {a.label} — {a.hint}
            </option>
          ))}
        </Select>
        <Select
          label="Duration"
          value={String(draft.defaultDuration)}
          onChange={(e) => set("defaultDuration", Number(e.target.value))}
        >
          {DURATION_META.map((d) => (
            <option key={d.value} value={d.value}>
              {d.label}
            </option>
          ))}
        </Select>
        <Select
          label="Quality"
          value={draft.defaultResolution}
          onChange={(e) => set("defaultResolution", e.target.value)}
        >
          {RESOLUTION_META.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </Select>
        <Select
          label="Style"
          value={draft.defaultStyle}
          onChange={(e) => set("defaultStyle", e.target.value)}
        >
          {STYLE_META.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </Select>
        <Select
          label="Camera"
          value={draft.defaultCamera}
          onChange={(e) => set("defaultCamera", e.target.value)}
        >
          {CAMERA_MOVE_META.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </Select>
      </div>

      <label className="mt-4 flex items-center gap-3 text-sm">
        <input
          type="checkbox"
          checked={draft.autoplayPreviews}
          onChange={(e) => set("autoplayPreviews", e.target.checked)}
          className="ring-focus size-4.5 accent-[var(--color-iris)]"
        />
        Autoplay video previews in the library
      </label>

      <Button
        variant="primary"
        className="mt-5"
        loading={saving}
        onClick={save}
      >
        Save defaults
      </Button>
    </section>
  );
}

function AccountSection({
  email,
  name,
  onSaved,
}: {
  email: string;
  name: string | null;
  onSaved: (message: string) => Promise<void>;
}) {
  const toast = useToast();
  const [displayName, setDisplayName] = useState(name ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await api.updateAccount({
        name: displayName.trim() || null,
        ...(newPassword ? { currentPassword, newPassword } : {}),
      });
      setCurrentPassword("");
      setNewPassword("");
      await onSaved("Account updated.");
    } catch (error) {
      toast.push(
        error instanceof Error ? error.message : "Could not update account.",
        "error",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel p-5">
      <h2 className="text-base font-medium">Account</h2>
      <p className="mt-1 text-sm text-ink-dim">{email}</p>

      <div className="mt-4 flex flex-col gap-4">
        <TextInput
          label="Display name"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          placeholder="Your name"
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput
            label="Current password"
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Only to change password"
          />
          <TextInput
            label="New password"
            type="password"
            autoComplete="new-password"
            minLength={10}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="At least 10 characters"
          />
        </div>
      </div>

      <Button variant="primary" className="mt-5" loading={saving} onClick={save}>
        Save account
      </Button>
    </section>
  );
}
