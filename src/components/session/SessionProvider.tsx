"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { api, type CreditsDto, type MeResponse } from "@/lib/client/api";

interface SessionState extends MeResponse {
  refresh: () => Promise<void>;
  setCredits: (credits: CreditsDto) => void;
}

const SessionContext = createContext<SessionState | null>(null);

export function useSession(): SessionState {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error("useSession must be used inside <SessionProvider>");
  }
  return context;
}

/**
 * Holds the signed-in user, live credit balance, saved defaults and the
 * provider registry. Seeded from the server on first render so the shell paints
 * with real data instead of a loading flash.
 */
export function SessionProvider({
  initial,
  children,
}: {
  initial: MeResponse;
  children: React.ReactNode;
}) {
  const [state, setState] = useState<MeResponse>(initial);

  useEffect(() => setState(initial), [initial]);

  const refresh = useCallback(async () => {
    try {
      setState(await api.me());
    } catch {
      // A failed refresh should never blank the UI; the next poll will retry.
    }
  }, []);

  const setCredits = useCallback((credits: CreditsDto) => {
    setState((prev) => ({ ...prev, credits: { ...prev.credits, ...credits } }));
  }, []);

  const value = useMemo(
    () => ({ ...state, refresh, setCredits }),
    [state, refresh, setCredits],
  );

  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  );
}
