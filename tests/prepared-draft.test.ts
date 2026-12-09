import { test } from "node:test";
import assert from "node:assert/strict";
import { restorePreparedDraft } from "../lib/prepared-draft";

test("prepared proposal survives re-verification only for the same wallet, inputs and unexpired ticket window", () => {
  const prepared = { plan: { proposer: "wallet-a", batches: [[]] }, ticket: "server-signed-ticket" };
  const saved = JSON.stringify({ wallet: "wallet-a", basis: "unchanged-inputs", expires: 10_000, prepared });
  assert.deepEqual(restorePreparedDraft(saved, "wallet-a", "unchanged-inputs", 1000), prepared);
  assert.equal(restorePreparedDraft(saved, "wallet-b", "unchanged-inputs", 1000), null);
  assert.equal(restorePreparedDraft(saved, "wallet-a", "edited-inputs", 1000), null);
  assert.equal(restorePreparedDraft(saved, "wallet-a", "unchanged-inputs", 10_000), null);
  assert.equal(restorePreparedDraft("invalid JSON", "wallet-a", "unchanged-inputs", 1000), null);
});
