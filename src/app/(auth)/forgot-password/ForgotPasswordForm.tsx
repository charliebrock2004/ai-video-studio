"use client";

import { useState } from "react";
import { FormError, FormNotice } from "@/components/auth/AuthCard";
import { Button } from "@/components/ui/Button";
import { TextInput } from "@/components/ui/Field";
import { api } from "@/lib/client/api";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setPending(true);
    try {
      const result = await api.requestReset({ email });
      setNotice(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the link.");
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <FormError message={error} />
      <FormNotice message={notice} />
      <TextInput
        label="Email"
        type="email"
        autoComplete="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="you@studio.com"
      />
      <Button type="submit" variant="primary" size="lg" fullWidth loading={pending}>
        Send reset link
      </Button>
      <p className="text-xs leading-relaxed text-ink-faint">
        No mail provider is configured in this build, so the reset link is
        printed to the server console instead of being emailed.
      </p>
    </form>
  );
}
