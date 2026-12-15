import { test } from "node:test";
import assert from "node:assert/strict";
import { readGuideSource } from "../lib/server/proposal-guides";
import { descriptionAwards } from "../lib/historical-awards";
import { linkedWorkbooks } from "../lib/reward-workbook-links";
import { historyDocument } from "../lib/proposal-history";

const id = "E3YKK1YsswKuz4Sp8GWmJr7ZYRS788xYFsSoKhfo1Q88";
const gateway = "https://gateway.irys.xyz/" + id;
const cdn = "https://yhhiahdohora3yzylundgcxqiup5rjctd34456gausjknqae2v4q.mainnet-1.datasprite-cdn.com/" + id + "/";
const wallet = "D9GoYMk3VcEt2TEn7sSkuYnsYdyDqk7w4ZcHJdtDNZfN";
const sheet = "https://docs.google.com/spreadsheets/d/aaaaaaaaaaaaaaaaaaaaaaaaaaa/edit";

test("Irys rich text follows only the matching item and preserves links and reward columns", async t => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: string, init: RequestInit) => {
    calls.push(input);
    assert.equal(init.credentials, "omit");
    if (input === gateway) {
      assert.equal(init.redirect, "manual");
      return Response.redirect(cdn, 302);
    }
    assert.equal(init.redirect, "error");
    return new Response(`<h1><strong>Governance Participation Rewards Calculation</strong></h1>
      <p>Send 100,000 USDC to ${wallet}</p>
      <p><a href="${sheet}?gid=23&amp;foo=1"><strong>Scores</strong></a></p>
      <script>alert(1)</script><img src="https://invalid.example/image">
      <a href="javascript:alert(1)">label</a>
      <table><tr><th>Wallet address</th><th>Final rewards (USDC)</th></tr>
      <tr><td><p>${wallet}</p></td><td>377.96</td></tr></table>`,
      { headers: { "content-type": "application/octet-stream" } });
  });
  const { body } = await readGuideSource(gateway + "?ignored=1#fragment");
  assert.deepEqual(calls, [gateway, cdn]);
  assert.equal(historyDocument(gateway)?.label, "Irys");
  assert.match(body!, /^# Governance Participation Rewards/);
  assert.doesNotMatch(body!, /alert|javascript:|invalid.example|<img/);
  assert.deepEqual(linkedWorkbooks(body), [{ url: sheet, label: "Scores" }]);
  assert.equal(descriptionAwards(body!, "guba").wallets.get(wallet)?.usdc, BigInt(377960000));
});

test("Irys supports Markdown and complete Gist JSON, without inferring transfers from text", async t => {
  let payload = `<p>Send 100,000 USDC to ${wallet}</p>`;
  t.mock.method(globalThis, "fetch", async () => new Response(payload));
  assert.equal(descriptionAwards((await readGuideSource(gateway)).body!, "guba").wallets.size, 0);
  const md = `| Wallet | SOL |\n|---|---|\n| ${wallet} | 1.279935469 |`;
  for (payload of [md, JSON.stringify({files: {a: {filename:"proposal.md", content:md}}})]) {
    const { body } = await readGuideSource(gateway);
    assert.equal(body, md);
    assert.equal(descriptionAwards(body!, "guba").totals.sol, BigInt(1279935469));
  }
  for (payload of ["", "{broken", JSON.stringify({files:{a:{filename:"data.exe", content:"invalid"}}}), "binary\u0000data", "<html>error</html>", "x".repeat(60001),
    JSON.stringify({files:{a:{content:md, truncated:true}}}), '{"error":"missing"}']) {
    assert.ok((await readGuideSource(gateway)).note);
  }
});

test("invalid Irys URLs and unexpected redirect targets never trigger a follow-up fetch", async t => {
  let location = "";
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.redirect(location));
  for (const url of [gateway + "/extra", gateway.replace(".xyz", ".xyz.example"), gateway.slice(0, -6)]) {
    assert.ok((await readGuideSource(url)).note);
  }
  assert.equal(fetch.mock.callCount(), 0);
  for (location of [cdn.replace(".com", ".com.example"), cdn.replace(id, "other"), "https://localhost/"]) {
    await assert.rejects(readGuideSource(gateway), /Unexpected Irys redirect/);
  }
  assert.equal(fetch.mock.callCount(), 3);
});
