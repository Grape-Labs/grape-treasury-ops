import { test } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { NextRequest } from "next/server";
import { importRewardWorkbook, type WorkbookGrid } from "../lib/reward-import";
import { importedSnapshotActive } from "../lib/reward-source";
import {
  calculateRewards,
  parseCycle,
  proposalIssues,
  rewardProposal,
} from "../lib/rewards";
import {
  boundedBytes,
  downloadSpreadsheet,
  readRewardWorkbook,
  spreadsheetId,
  validateWorkbookZip,
} from "../lib/server/reward-workbook";
import { POST } from "../app/api/rewards/import/route";
const wallet = "GrapevviL94JZRiZwn2LjpWtmDacXU8QhAJvzpUMMFdL";
function sheetFixture(legacy = false): WorkbookGrid {
  const memberHeader = legacy
    ? [
        null,
        null,
        null,
        null,
        "DISCORD NAME",
        "Discord ID (QA!)",
        "WALLET ADDRESS",
        "FINAL REWARDS",
      ]
    : [
        "DISCORD NAME",
        "Discord ID (QA!)",
        "WALLET ADDRESS",
        "GRAPE FINAL REWARDS",
      ];
  const memberRow = legacy
    ? [null, null, null, null, "Member A", "id-1", wallet, 33]
    : ["Member A", "id-1", wallet, 33];
  const meritHeader = [...memberHeader],
    meritRow = [...memberRow];
  meritHeader.push(null, "Task List", "TASK ID", "TOTAL POOL");
  meritRow.push(null, "Research", "GMERIT09", 100);
  return {
    title: legacy ? "December 2025" : "October 2026",
    sheets: {
      "EMISSIONS RESULTS": [
        [],
        [null, null, null, null, null, 1],
        [],
        [],
        [],
        ["Total Budget", 100, 100, 10, 100, 100],
        ["FINAL REWARDS", 33, 22, 1, 33, 33],
      ],
      "Grape Members": [[], [], ["Member A", "id-1", wallet]],
      "REF: PERFORM": [
        [],
        [
          "DISCORD NAME",
          "Discord ID (QA!)",
          "WALLET ADDRESS",
          "GRAPE FINAL REWARDS",
          null,
          "Task List",
          "TASK ID",
          "TOTAL POOL",
        ],
        ["Member A", "id-1", wallet, 33, null, "Build", "GTASK01", 100],
        [
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          "MAX EMISSION per",
          25,
        ],
      ],
      "REF: GUBA": [
        [],
        [
          "DISCORD NAME",
          "Discord ID (QA!)",
          "WALLET ADDRESS",
          "USDC FINAL REWARDS",
          "SOL FINAL REWARDS",
        ],
        ["Member A", "id-1", wallet, 22, 1],
        [null, null, null, null, null, null, "MAX EMISSION per", 25, 2.5],
      ],
      "REF: MERIT": [
        [],
        meritHeader,
        meritRow,
        [
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          "MAX EMISSION per",
          50,
        ],
      ],
      "REF: GUBA MERIT": [
        [],
        [
          "DISCORD NAME",
          "Discord ID (QA!)",
          "WALLET ADDRESS",
          "USDC FINAL REWARDS",
        ],
        ["Member A", "id-1", wallet, 33],
        [null, null, null, null, "MAX EMISSION per", 50],
      ],
      "SCORE: PERFORM & GUBA EMIT": [
        ["October"],
        [],
        [],
        [],
        [],
        ["Member A", "Build", "LEVEL 2 (66%)"],
      ],
      "SCORE: MERIT EMIT & GUBA MERIT": [
        ["Q3"],
        [],
        [],
        [],
        [],
        ["Member A", "Research", "LEVEL 1 (33%)"],
      ],
      ...(legacy
        ? {}
        : {
            "GUS: POOLS": [
              [],
              [
                "Task List",
                "TASK ID",
                "GRAPE POOLS",
                "USDC POOLS",
                "SOL POOLS",
                null,
                "POOL RATIO",
                null,
                "SINGLE CAP",
                "MULTI CAP",
              ],
              ["Build", "GTASK01", 100, 100, 10, null, 1, null, 1, 0.66],
            ],
          }),
    },
  };
}
test("imports both original layouts and preserves source payouts rather than imposing new formulas/caps", () => {
  for (const legacy of [false, true]) {
    const c = importRewardWorkbook(sheetFixture(legacy), "source.xlsx");
    assert.equal(c.sheetImport?.profile, legacy ? "GRIPv2" : "GRIPv3");
    assert.equal(c.members.length, 1);
    assert.equal(c.contributions.length, 2);
    assert.equal(c.performanceGrapeCap, 25);
    assert.deepEqual(c.sheetImport!.blockers, []);
    assert.ok(importedSnapshotActive(c));
    assert.deepEqual(calculateRewards(c).allocated, {
      grape: 66,
      usdc: 55,
      sol: 1,
    });
    c.contributions.forEach((r) => (r.reviewed = true));
    c.policyConfirmed = true;
    assert.deepEqual(proposalIssues(c), []);
    assert.match(rewardProposal(c), /original workbook payouts preserved/);
    assert.deepEqual(parseCycle(JSON.parse(JSON.stringify(c))), c);
  }
});
test("wallet/evidence/call edits preserve payouts; score edits invalidate snapshot and block export", () => {
  const c = importRewardWorkbook(sheetFixture(), "source.xlsx");
  c.members[0].wallet = "";
  c.contributions[0].evidence = "Call evidence";
  assert.ok(importedSnapshotActive(c));
  c.contributions[0].level = 100;
  assert.ok(!importedSnapshotActive(c));
  assert.ok(proposalIssues(c).some((s) => s.includes("inputs changed")));
  c.sheetImport!.mode = "recalculate";
  assert.ok(!proposalIssues(c).some((s) => s.includes("inputs changed")));
});
test("mismatched source totals, errored values and missing tabs are not silently accepted", () => {
  const w = sheetFixture();
  w.sheets["EMISSIONS RESULTS"][6][1] = 90;
  assert.ok(
    importRewardWorkbook(w, "source.xlsx").sheetImport!.blockers.some((s) =>
      s.includes("reconcile"),
    ),
  );
  w.sheets["REF: PERFORM"][2][3] = "#REF!";
  assert.throws(() => importRewardWorkbook(w, "source.xlsx"), /errored/);
  delete w.sheets["REF: PERFORM"];
  assert.throws(
    () => importRewardWorkbook(w, "source.xlsx"),
    /Missing worksheet/,
  );
});
test("XLSX reader uses saved formula results including zero without evaluating formulas", async () => {
  const source = sheetFixture();
  const wb = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(source.sheets)) {
    const sheet = wb.addWorksheet(name.replace(/:/g, ""));
    rows.forEach((row, i) => {
      sheet.getRow(i + 1).values = row as ExcelJS.CellValue[];
    });
  }
  wb.getWorksheet("REF PERFORM")!.getCell("D3").value = {
    formula: "33",
    result: 33,
  };
  const bytes = Buffer.from(await wb.xlsx.writeBuffer());
  const c = await readRewardWorkbook(bytes, "upload", "October 2026");
  assert.equal(calculateRewards(c).allocated.grape, 66);
  wb.getWorksheet("REF PERFORM")!.getCell("D3").value = { formula: "33" };
  await assert.rejects(
    readRewardWorkbook(
      Buffer.from(await wb.xlsx.writeBuffer()),
      "upload",
      "test",
    ),
    /errored/,
  );
});
test("Google link parsing rejects arbitrary destinations and deep links import the whole workbook", () => {
  const id = "1f-MNR3Q7falz-rtZ9KzkTOcEbxUbknfQcije9b9QKH0";
  assert.equal(
    spreadsheetId(
      `https://docs.google.com/spreadsheets/d/${id}/edit?gid=123#gid=123`,
    ),
    id,
  );
  for (const url of [
    "http://127.0.0.1",
    `https://docs.google.com.evil.test/spreadsheets/d/${id}/edit`,
    `https://user:pass@docs.google.com/spreadsheets/d/${id}/edit`,
    `https://docs.google.com:444/spreadsheets/d/${id}/edit`,
  ])
    assert.throws(() => spreadsheetId(url));
});
test("Google export never follows a redirect to a non-Google host or forwards credentials", async () => {
  const original = global.fetch;
  const requests: string[] = [];
  global.fetch = (async (input, init) => {
    requests.push(String(input));
    assert.equal(init?.credentials, "omit");
    assert.equal(init?.redirect, "manual");
    return new Response(null, {
      status: 302,
      headers: { location: "http://127.0.0.1/private" },
    });
  }) as typeof fetch;
  try {
    await assert.rejects(
      downloadSpreadsheet(
        "https://docs.google.com/spreadsheets/d/1f-MNR3Q7falz-rtZ9KzkTOcEbxUbknfQcije9b9QKH0/edit",
      ),
      /sign-in/,
    );
    assert.equal(requests.length, 1);
  } finally {
    global.fetch = original;
  }
});
test("workbook body is bounded and malformed ZIP data is rejected", async () => {
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(new Uint8Array(100));
      c.close();
    },
  });
  await assert.rejects(boundedBytes(stream, 50), /exceeds/);
  assert.throws(() => validateWorkbookZip(Buffer.from("invalid")), /xlsx/);
});
test("import route enforces membership and origin before reading files or fetching URLs", async () => {
  const original = global.fetch;
  global.fetch = (async () => {
    throw Error("No external request should occur");
  }) as typeof fetch;
  try {
    const denied = await POST(
      new NextRequest("https://treasury.example/api/rewards/import", {
        method: "POST",
        headers: {
          origin: "https://treasury.example",
          "content-type": "application/json",
        },
        body: JSON.stringify({ url: "https://docs.google.com" }),
      }),
    );
    assert.equal(denied.status, 401);
    assert.match(denied.headers.get("cache-control") ?? "", /no-store/);
    const foreign = await POST(
      new NextRequest("https://treasury.example/api/rewards/import", {
        method: "POST",
        headers: { origin: "https://evil.example" },
      }),
    );
    assert.equal(foreign.status, 403);
  } finally {
    global.fetch = original;
  }
});

test("Gist links group tabs, preserve workbook choices and discard unrelated URLs and parameters", async () => {
  const { linkedWorkbooks } = await import("../lib/reward-workbook-links");
  const base = "https://docs.google.com/spreadsheets/d/";
  const first = base + "1f-MNR3Q7falz-rtZ9KzkTOcEbxUbknfQcije9b9QKH0/edit";
  const second = base + "1NvTk05JrrIcpKxCOqRH9yvHC2PQ6Hkh83iO-xrRVZRA/edit";
  const body = [
    `[Score:Perform & GUBA Emit Sheet](${first}?gid=871403940#gid=871403940)`,
    `[REF PERFORM SHEET](${first}?gid=143735869)`,
    `<${second}?pli=1&gid=256638323>`,
    first.replace("docs.google.com", "docs.google.com.invalid"),
    first.replace("https:", "http:"),
    base + "short/edit",
  ].join("\n");
  const choices = linkedWorkbooks(body);
  assert.deepEqual(choices.map(link => link.url), [first, second]);
  assert.equal(choices[0].label, "Score:Perform & GUBA Emit Sheet");
  assert.equal(linkedWorkbooks(undefined, second)[0].url, second);
  assert.deepEqual(linkedWorkbooks("No workbook attached"), []);
});

test("opening historical rewards retains workbook periods and payouts in a separate draft", async () => {
  const { withHistoryGuide } = await import("../lib/proposal-history");
  const { reviewedProposalGuide } = await import("../lib/reward-proposals");
  const { retainWorkingDraft } = await import("../lib/reward-collaboration");
  const prior = importRewardWorkbook(sheetFixture(true), "prior.xlsx");
  const current = retainWorkingDraft([], crypto.randomUUID(), prior, "review");
  const workbook = importRewardWorkbook(sheetFixture(), "historical.xlsx");
  const guide = reviewedProposalGuide("grapeMerit");
  const opened = retainWorkingDraft(current.drafts, crypto.randomUUID(), withHistoryGuide(workbook, "grapeMerit", guide), "review");
  const restored = opened.drafts[0].cycle;
  assert.deepEqual(opened.drafts[1], current.drafts[0]);
  assert.deepEqual(restored.proposalPeriods, { performance: "October 2026", merit: "Q3 2026" });
  assert.equal(restored.proposalGuides?.grapeMerit?.id, guide.id);
  assert.equal(restored.proposalProgram, "grapeMerit");
  assert.equal(restored.policyConfirmed, false);
  assert.equal(restored.proposalDocuments, undefined);
  assert.ok(importedSnapshotActive(restored));
  assert.deepEqual(calculateRewards(restored).allocated, { grape: 66, usdc: 55, sol: 1 });
});
