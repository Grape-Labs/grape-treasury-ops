import type { GovernanceDraftPlan } from "./governance-draft";
export type PreparedDraft = { plan: GovernanceDraftPlan; ticket: string };
export function restorePreparedDraft(value: string | null, wallet: string, basis: string, now = Date.now()): PreparedDraft | null {
  try {
    const saved = JSON.parse(value ?? "null");
    if (!saved || saved.wallet !== wallet || saved.basis !== basis || !Number.isFinite(saved.expires) || saved.expires <= now || saved.expires > now + 30 * 60_000 || saved.prepared?.plan?.proposer !== wallet || typeof saved.prepared.ticket !== "string" || !Array.isArray(saved.prepared.plan.batches)) return null;
    // The server verifies the signed plan hash and ticket again before anything is signed.
    return saved.prepared;
  } catch { return null; }
}
