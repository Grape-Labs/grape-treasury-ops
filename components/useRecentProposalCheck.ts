"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useWallet } from "./WalletProvider";
import type { RecentProposalCheck } from "@/lib/governance-conflicts";
export function useRecentProposalCheck() {
  const { account } = useWallet();
  const [check, setCheck] = useState<RecentProposalCheck | null>(null);
  const [pending, setPending] = useState(true), [error, setError] = useState("");
  const request = useRef<AbortController | null>(null), generation = useRef(0);
  const accept = useCallback((value: RecentProposalCheck) => {
    generation.current++; request.current?.abort();
    setCheck((current) => !current || Date.parse(value.checkedAt) >= Date.parse(current.checkedAt) ? value : current);
    setPending(false); setError("");
  }, []);
  const refresh = useCallback(async (fresh = true) => {
    if (!account) return;
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    const attempt = ++generation.current; setPending(true); setError("");
    try {
      const response = await fetch("/api/rewards/governance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "recent", refresh: fresh }), signal: controller.signal });
      const data = await response.json();
      if (!response.ok) throw Error(data.error ?? "Could not check the latest Grape proposals.");
      if (!Array.isArray(data.proposals) || data.proposals.length > 10 || !Number.isFinite(Date.parse(data.checkedAt))) throw Error("The recent proposal check returned an incomplete result.");
      if (attempt === generation.current) { setCheck(data); setPending(false); }
    } catch (error) {
      if (!controller.signal.aborted && attempt === generation.current) { setError(error instanceof Error ? error.message : "Could not check recent proposals. Retry before creating a draft."); setPending(false); }
    }
  }, [account?.address]);
  useEffect(() => { setCheck(null); void refresh(false); return () => { generation.current++; request.current?.abort(); }; }, [refresh]);
  return { check, pending, error, refresh, accept };
}
export type ProposalHistoryState = ReturnType<typeof useRecentProposalCheck>;
