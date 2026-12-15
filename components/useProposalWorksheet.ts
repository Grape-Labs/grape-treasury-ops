"use client";
import { useEffect, useRef, useState } from "react";
import { useWallet } from "./WalletProvider";
import type { RewardCycle } from "@/lib/rewards";
import { streamProposalIssues, type RewardTemplate } from "@/lib/reward-proposals";
import { canonical, sha256 } from "@/lib/reward-versions";
import { currentProposalSnapshot, createProposalSnapshot, proposalSnapshotBasis, validProposalSnapshotRef, verifyProposalSnapshot, type ProposalSnapshot, type ProposalSnapshotRef } from "@/lib/proposal-snapshot";
import { quoteProposalSnapshot, uploadProposalSnapshot } from "@/lib/proposal-snapshot-upload";
import { archiveCostLabel, archiveErrorMessage, type EncryptedArchiveQuote } from "@/lib/reward-archive-upload";

type Prepared = { snapshot: ProposalSnapshot; basis: string; quote: EncryptedArchiveQuote };

function worksheetUrl(archiveId: string) {
  return `${window.location.origin}/rewards/snapshot/${archiveId}`;
}
export function useProposalWorksheet(cycle: RewardCycle, program: RewardTemplate, onSaved: (ref: ProposalSnapshotRef) => void) {
  const { account, signMessage } = useWallet();
  const [pending, setPending] = useState(false), [message, setMessage] = useState("");
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const preparedRef = useRef<Prepared | null>(null), savedRef = useRef<ProposalSnapshotRef | null>(null);
  const active = useRef(true), busy = useRef(false);
  const latest = useRef({ cycle, program, wallet: account?.address, onSaved });
  latest.current = { cycle, program, wallet: account?.address, onSaved };
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const storageScope = `grape:public-proposal-worksheet:${account?.address}:${program}`;
  const basis = proposalSnapshotBasis(cycle, program);
  useEffect(() => {
    let cancelled = false;
    if (currentProposalSnapshot(cycle, program)) return;
    void (async () => {
      try {
        const storage = `${storageScope}:${await sha256(basis)}`;
        const raw = sessionStorage.getItem(`${storage}:pending`);
        if (!raw || raw.length > 2200000) return;
        const value = JSON.parse(raw) as Prepared;
        if (value.basis !== basis || value.snapshot.author !== account?.address || canonical(value.snapshot.data) !== basis || !/^\d+$/.test(value.quote.winc) || !Number.isFinite(value.quote.bytes)) return;
        await verifyProposalSnapshot(value.snapshot);
        if (!cancelled && !busy.current) {
          preparedRef.current = value; setPrepared(value);
          setMessage("An earlier worksheet upload has no confirmed receipt. Download its recovery record and check the upload service before saving again to avoid duplicate charges.");
        }
      } catch { /* Leave an unreadable recovery record untouched. */ }
    })();
    return () => { cancelled = true; };
  }, [storageScope, basis, account?.address]);
  function unchanged(basis: string, wallet: string) {
    return active.current && latest.current.wallet === wallet && latest.current.program === program && proposalSnapshotBasis(latest.current.cycle, program) === basis;
  }
  function remember(ref: ProposalSnapshotRef, storage: string) {
    savedRef.current = ref;
    // Keep the accepted receipt even if the following GitHub request fails.
    try { sessionStorage.setItem(`${storage}:receipt`, JSON.stringify(ref)); } catch {}
    latest.current.onSaved(ref);
  }
  async function ensure(approvedWinc = "0"): Promise<ProposalSnapshotRef> {
    if (!account || busy.current) throw Error("Wait for the current worksheet save to finish.");
    const wallet = account.address, basis = proposalSnapshotBasis(cycle, program);
    const existing = currentProposalSnapshot(cycle, program);
    if (existing) {
      const url = worksheetUrl(existing.archiveId);
      if (existing.url === url) return existing;
      const moved = { ...existing, url };
      latest.current.onSaved(moved);
      return moved;
    }
    busy.current = true; setPending(true); setMessage("");
    try {
      const storage = `${storageScope}:${await sha256(basis)}`;
      let restored = savedRef.current;
      if (restored?.basis !== basis) {
        try { const raw = sessionStorage.getItem(`${storage}:receipt`); if (raw && raw.length < 1100000) { const ref = JSON.parse(raw); if (validProposalSnapshotRef(ref)) restored = ref; } } catch {}
      }
      if (!unchanged(basis, wallet)) throw Error("The worksheet changed. Save its current figures before publishing the proposal.");
      if (restored?.basis === basis) {
        const moved = { ...restored, url: worksheetUrl(restored.archiveId) };
        remember(moved, storage);
        return moved;
      }
      let prepared = preparedRef.current;
      if (!prepared || prepared.basis !== basis || prepared.snapshot.author !== wallet) {
        setMessage("Approve the public worksheet signature in your wallet…");
        const snapshot = await createProposalSnapshot(cycle, program, wallet, signMessage);
        const quote = await quoteProposalSnapshot(snapshot, wallet, signMessage);
        prepared = { snapshot, basis, quote };
        preparedRef.current = prepared; setPrepared(prepared);
      }
      if (prepared.quote.canUpload === false) throw Error("Insufficient Turbo credits. Add credits and recheck the estimate.");
      if (BigInt(prepared.quote.winc) > BigInt(approvedWinc))
        throw Error("This upload requires Turbo credits. Review the estimate and approve it to continue.");
      if (!unchanged(basis, wallet)) throw Error("The worksheet changed. Review it again before uploading.");
      const reviewIssues = streamProposalIssues(latest.current.cycle, program);
      if (reviewIssues.length) throw Error(`Before saving: ${reviewIssues.join(" ")}`);
      sessionStorage.setItem(`${storage}:pending`, JSON.stringify(prepared));
      setMessage("Saving the signed public worksheet to Arweave…");
      let archiveId: string;
      try { archiveId = await uploadProposalSnapshot(prepared.snapshot, wallet, signMessage, prepared.quote.winc); }
      catch (error) {
        if (["ARCHIVE_PAYMENT_REQUIRED", "ARCHIVE_QUOTE_CHANGED"].includes((error as { code?: string })?.code ?? "")) sessionStorage.removeItem(`${storage}:pending`);
        throw Error(archiveErrorMessage(error).replaceAll("checkpoint", "worksheet"));
      }
      const ref: ProposalSnapshotRef = {
        archiveId, url: worksheetUrl(archiveId), hash: prepared.snapshot.hash,
        basis, revision: prepared.snapshot.revision, period: prepared.snapshot.data.period, author: wallet, createdAt: prepared.snapshot.createdAt,
      };
      // Always retain a returned receipt; edits during upload must not lose it.
      savedRef.current = ref;
      let retained = true;
      try { sessionStorage.setItem(`${storage}:receipt`, JSON.stringify(ref)); sessionStorage.removeItem(`${storage}:pending`); } catch { retained = false; }
      if (!unchanged(basis, wallet)) throw Error(`The worksheet was saved at ${ref.url}, but you edited it during upload. Your newer edits are preserved; save the current worksheet before publishing a Gist.`);
      latest.current.onSaved(ref);
      setMessage(`Upload accepted. ${archiveCostLabel(prepared.quote)}. Archive availability and settlement may still be pending.${retained ? "" : " The receipt could not be saved in this tab; copy the worksheet link now."}`);
      return ref;
    } finally { busy.current = false; if (active.current) setPending(false); }
  }
  async function save() { try { return await ensure(visible?.quote.winc); } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save the worksheet."); } }
  async function recheck() {
    if (!account || !preparedRef.current || busy.current || preparedRef.current.snapshot.author !== account.address) return;
    setPending(true); busy.current = true;
    try {
      const value = preparedRef.current;
      const quote = await quoteProposalSnapshot(value.snapshot, account.address, signMessage);
      preparedRef.current = { ...value, quote }; setPrepared(preparedRef.current);
      setMessage("Estimate refreshed. Review it before saving.");
    } catch { setMessage("Could not refresh the upload estimate. Your draft is unchanged."); }
    finally { setPending(false); busy.current = false; }
  }
  const visible = prepared?.basis === proposalSnapshotBasis(cycle, program) && prepared.snapshot.author === account?.address ? prepared : null;
  return { ensure, save, recheck, pending, message, prepared: visible, current: currentProposalSnapshot(cycle, program),
    estimate: visible ? archiveCostLabel(visible.quote) : "",
    recovery: () => canonical({ prepared: preparedRef.current, receipt: savedRef.current }),
  };
}
