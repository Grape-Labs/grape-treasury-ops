import test from "node:test";
import assert from "node:assert/strict";
import { awardSetup, awardText, compareAwards, descriptionAwards, historicalAwards } from "../lib/historical-awards";
import { GRAPE_MINT } from "../lib/membership";
import { USDC_MINT } from "../lib/report-history";
import { reviewedProposalGuide, proposalAllocation } from "../lib/reward-proposals";
import { newPeriodWorksheet } from "../lib/reward-period";
import { withHistoryGuide } from "../lib/proposal-history";
import { parseCycle } from "../lib/rewards";

const a = "D9GoYMk3VcEt2TEn7sSkuYnsYdyDqk7w4ZcHJdtDNZfN";
const b = "hc9U6ZbXm4C2f38d7ZsDz2ugrHkpQebDSf47M4HWMga";
const body = `| FINAL REWARDS | 3,623.78 | 12.271625940 |
| WALLET ADDRESS | FINAL REWARDS (USDC) | FINAL REWARDS (SOL) |
| --- | ---: | ---: |
| ${a} | 377.96 | 1.279935469 |
| ${b} | 20.40 | 0.069074454 |`;
const guide = {
  ...reviewedProposalGuide("guba"), title: "GUBA Graperator Performance Emission | August 2026", body,
  recipients: [
    {wallet:a, amount:"377.95", mint:USDC_MINT, option:0},
    {wallet:a, amount:"0.009999", mint:USDC_MINT, option:0},
    {wallet:a, amount:"1.279935469", mint:"SOL", option:0},
    {wallet:b, amount:"44", mint:USDC_MINT, option:1},
    {wallet:b, amount:"200", mint:GRAPE_MINT, option:0},
  ],
};

test("August-style award table and option-specific instructions stay separate to the smallest unit", () => {
  const { options, description, tokens } = historicalAwards(guide, "guba");
  const list = options.get(0)!;
  assert.equal(awardText(list.totals.usdc, "usdc"), "377.959999");
  assert.equal(awardText(list.totals.sol, "sol"), "1.279935469");
  assert.equal(awardText(description.totals.usdc, "usdc"), "398.36");
  assert.equal(awardText(description.totals.sol, "sol"), "1.349009923");
  assert.equal(options.get(1)?.wallets.size, 1);
  assert.equal(list.wallets.size, 1);
  assert.equal(list.totals.grape, undefined);
  const rows = compareAwards(list,description,tokens);
  assert.equal(rows.filter(row => row.differs).length, 2);
  assert.equal(rows.find(row => row.wallet === b)?.chain, undefined);
  assert.equal(compareAwards(description,description,tokens).some(row=>row.differs), false);
});

test("supports Gist-only and instruction-only proposals without fabricating a second source", () => {
  const gist = historicalAwards({...guide, recipients:undefined}, "guba");
  assert.equal(gist.options.size,0);
  assert.equal(gist.description.wallets.size,2);
  const chain = historicalAwards({...guide, body:undefined}, "guba");
  assert.equal(chain.description.wallets.size,0);
  assert.equal(chain.options.size,2);
  const other = historicalAwards(guide, "grip");
  assert.equal(other.description.wallets.size,0);
  assert.equal(other.options.get(0)?.wallets.size,1);
});

test("legacy Merit headers, formatted decimals, malformed amounts, and duplicates", () => {
  const data = descriptionAwards(`Wallet Address | Final Rewards
--- | ---
${a} | 1,468,472.34
${a} | 1,468,472.34
${b} | 1e4
bad | 100
`, "grapeMerit");
  assert.equal(data.inferred, true);
  assert.equal(data.skipped,3);
  assert.equal(awardText(data.totals.grape,"grape"),"1,468,472.34");
  assert.equal(awardSetup(data,"grapeMerit","GRAPE Merit Q3 2026").period,"Q3 2026");
  assert.equal(descriptionAwards(body.replace("377.96","377.9600001"),"guba").skipped,1);
});

test("starting a period retains source and budget suggestions without making old awards payable", () => {
  const {description} = historicalAwards(guide,"guba");
  const source = awardSetup(description,"guba",guide.title);
  assert.equal(source.period,"August 2026");
  const next = parseCycle(withHistoryGuide(newPeriodWorksheet(source,"2026-09","Q3 2026"),"guba",{...guide,awardSource:"description"}));
  assert.deepEqual(next.members.map(m=>m.wallet),[a,b]);
  assert.equal(next.performance.usdc,398.36);
  assert.equal(next.performance.sol,1.349009923);
  assert.equal(next.proposalGuides?.guba?.awardSource,"description");
  assert.equal(next.proposalDocuments,undefined);
  assert.equal(next.policyConfirmed,false);
  assert.deepEqual(proposalAllocation(next,"guba").recipients,[]);
  assert.equal(next.contributions.length,0);
});
