import { test } from "node:test";
import assert from "node:assert/strict";
import { filterHistory, historyDocument, withHistoryGuide } from "../lib/proposal-history";
import { freshCycle } from "../lib/rewards";
import { reviewedProposalGuide } from "../lib/reward-proposals";
import { newPeriodWorksheet } from "../lib/reward-period";

test("search across periods and programs retains active and unclassified proposals", () => {
  const a = { title: "GRIPv3 Performance | November 2025", state: "Completed", id: "A", descriptionUrl: "https://gist.github.com/user/123", createdAt: null };
  const b = { ...a, title: "GUBA Merit Q3 2025", state: "Voting", id: "B" };
  const c = { ...a, title: "Other DAO decision", id: "C" };
  const rows = [a,b,c];
  assert.deepEqual(filterHistory(rows, "", "", ""), rows);
  assert.deepEqual(filterHistory(rows, "2025 NOV", "grip", ""), [a]);
  assert.deepEqual(filterHistory(rows, "gist", "gubaMerit", "Voting"), [b]);
  assert.deepEqual(filterHistory(rows, "", "guba", ""), []);
});

test("cancelled, vetoed and defeated proposals stay out of history without altering governance data", () => {
  const rows = ["Cancelled", "Canceled", "Vetoed", "Defeated", "Completed"].map(state => ({
    state, id: state, title: "GRIPv3 Performance | November 2025", descriptionUrl: "", createdAt: null,
  }));
  assert.deepEqual(filterHistory(rows, "", "", ""), rows.slice(4));
  for (const { state } of rows.slice(0, 4)) {
    assert.deepEqual(filterHistory(rows, "November", "grip", state), []);
  }
  assert.deepEqual(filterHistory(rows, "Cancelled", "", ""), []);
  assert.equal(rows.length, 5);
});

test("only safe HTTPS descriptions are clickable and Gist labels require the exact host", () => {
  for (const raw of ["", "javascript:alert(1)", "https://gist.github.com@evil.example/", "http://example.org", "https://example.org:8443"]) assert.equal(historyDocument(raw), undefined);
  assert.equal(historyDocument("https://gateway.irys.xyz/E3YKK1YsswKuz4Sp8GWmJr7ZYRS788xYFsSoKhfo1Q88"), undefined);
  assert.equal(historyDocument("https://gist.github.com/x/123")?.label, "Gist");
  assert.equal(historyDocument("https://gist.github.com.example.org/")?.label, "gist.github.com.example.org");
});

test("references stay scoped to the chosen worksheet without importing payments or publishing the Gist", () => {
  const cycle = freshCycle();
  cycle.policyConfirmed = true;
  const guide = { ...reviewedProposalGuide("guba"), body: "old proposal", descriptionUrl: "https://gist.github.com/user/123" };
  const next = withHistoryGuide(newPeriodWorksheet(cycle, "2026-11", "Q4 2026"), "guba", guide);
  assert.equal(next.proposalGuides?.guba, guide);
  assert.equal(next.proposalGuides?.grip, undefined);
  assert.equal(next.proposalDocuments, undefined);
  assert.equal(next.policyConfirmed, false);
  assert.equal(cycle.policyConfirmed, true);
  assert.equal(cycle.proposalGuides, undefined);
  assert.deepEqual(next.members, cycle.members);
});
