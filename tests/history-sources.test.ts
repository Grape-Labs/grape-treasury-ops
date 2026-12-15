import { test } from "node:test";
import assert from "node:assert/strict";
import { historySources, checkpointMatches, sameHistoryPeriod, type SharedEntry } from "../lib/history-sources";
import { checkpointLink } from "../lib/reward-collaboration";
import { reviewedProposalGuide } from "../lib/reward-proposals";
import { historyDocument, withHistoryGuide } from "../lib/proposal-history";
import { freshCycle } from "../lib/rewards";

const origin = "https://treasuryops.governance.so";
const id = "u".repeat(43), hash = "a".repeat(64);
const url = origin + "/rewards/snapshot/" + id;
const guide = { ...reviewedProposalGuide("grip"), title: "GRIP Performance | November 2026" };

test("recognizes public worksheet links across app domains and ignores unrelated or malformed URLs", () => {
  const body = [
    `[Open worksheet](${url}). Signed permanent copy. Worksheet SHA-256: ${hash}.`,
    url.replace(origin, "https://grape-treasury-ops.vercel.app"),
    url.replace(origin, "https://treasuryops.governance.so.example").replace(id, "x".repeat(43)),
    url + "extra", url.replace(id, "short"), url.replace(id, "b".repeat(43)) + "?key=secret",
  ].join("\n");
  assert.deepEqual(historySources({ ...guide, body }, origin), { snapshots: [{ id, hash }], checkpoints: [] });
  assert.equal(historySources({ ...guide, descriptionUrl: url }, origin).snapshots[0].id, id);
});

test("checkpoint fragments are available for explicit verification but never saved as proposal references", () => {
  const key = "grape-recovery-v1." + "k".repeat(43);
  const link = checkpointLink(origin, { id, hash, key });
  const body = `[Shared](${link})\nOther text\n${link.replace(origin, "https://example.org")}\n${origin}/#checkpoint=invalid`;
  const source = { ...guide, descriptionUrl: link, body };
  assert.deepEqual(historySources(source, origin), { snapshots: [], checkpoints: [new URL(link).hash] });
  assert.equal(historyDocument(link), undefined);
  const saved = withHistoryGuide(freshCycle(), "grip", source);
  assert.doesNotMatch(JSON.stringify(saved), /checkpoint=|grape-recovery-v1/);
  assert.match(saved.proposalGuides!.grip!.body!, /Other text/);
});

test("local checkpoints distinguish recorded links from tentative period matches and keep sibling revisions", () => {
  const entry: SharedEntry = { url: "", period: "November 2026", periods: { performance: "November 2026", merit: "Q3 (Jul-Sep) 2026" }, revision: 1, cycleId: "cycle", hash, createdAt: "2026-12-01" };
  const sibling = { ...entry, hash: "b".repeat(64) };
  const exact = { ...entry, proposals: { grip: guide.id }, hash: "c".repeat(64) };
  const matches = checkpointMatches([entry, sibling, exact], guide, "grip");
  assert.deepEqual(matches.map(m => m.entry.hash), [exact.hash, entry.hash, sibling.hash]);
  assert.deepEqual(matches.map(m => m.exact), [true, false, false]);
  assert.ok(checkpointMatches([{ ...entry, snapshots: { grip: id } }], guide, "grip", [{id}])[0].exact);
  assert.ok(sameHistoryPeriod("GRAPE Merit Q3 2026", entry.periods!.merit, "grapeMerit"));
  assert.equal(sameHistoryPeriod("GRIP November 2025", entry.period, "grip"), false);
  assert.equal(sameHistoryPeriod("GRIP November 2026 and December 2026", entry.period, "grip"), false);
  assert.equal(sameHistoryPeriod("GRAPE Merit Q4 2026", entry.period, "grapeMerit"), false);
});
