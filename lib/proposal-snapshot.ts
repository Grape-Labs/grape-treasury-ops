import bs58 from "bs58";
import { calculateRewards, type RewardCycle, type Amounts } from "./rewards";
import { REWARD_TEMPLATES, proposalPeriod, proposalAllocation, tokenAmount, type RewardTemplate } from "./reward-proposals";
import { importedSnapshotActive, rewardFormulaProfile } from "./reward-source";
import { canonical, sha256, CALCULATION_VERSION } from "./reward-versions";
import { GUIDE_PROGRAMS, GUIDE_REALM } from "./proposal-guides";
import { validAddress } from "./treasury";

export const MAX_PROPOSAL_SNAPSHOT_BYTES = 1024 * 1024;
export type ProposalSnapshotData = {
  program: RewardTemplate; period: string; profile: string; calculationVersion: string;
  mode: "imported-payouts" | "recalculated"; months: number;
  tokens: { token: keyof Amounts; budget: number; distribution: string; cap: number | null }[];
  tasks: { id: string; name: string; weight: number; singleCap: number; multiCap: number; tokenWeights: Partial<Amounts> }[];
  rows: { participant: string; wallet: string; amounts: Partial<Record<keyof Amounts, string>>; levels: { task: string; level: number }[] }[];
};
export type ProposalSnapshotRef = {
  archiveId: string; url: string; hash: string; basis: string; revision: number;
  period: string; author: string; createdAt: string;
};
export type ProposalSnapshot = {
  format: "grape-public-proposal-worksheet"; schema: 1; realm: string;
  revision: number; parent: { archiveId: string; hash: string; revision: number } | null;
  author: string; createdAt: string; data: ProposalSnapshotData; hash: string; signature: string;
};
const digest = /^[a-f0-9]{64}$/, idPattern = /^[\w-]{43}$/;
const encoder = new TextEncoder();
export function proposalSnapshotData(cycle: RewardCycle, program: RewardTemplate): ProposalSnapshotData {
  const template = REWARD_TEMPLATES[program], result = calculateRewards(cycle);
  const allocation = proposalAllocation(cycle, program);
  const categories = cycle.categories.filter((cat) => cat.track === template.track);
  const taskIds = new Map(categories.map((cat, index) => [cat.id, `task-${index + 1}`]));
  return {
    program, period: proposalPeriod(cycle, program), profile: rewardFormulaProfile(cycle), calculationVersion: CALCULATION_VERSION,
    mode: importedSnapshotActive(cycle) ? "imported-payouts" : "recalculated", months: template.track === "merit" ? cycle.months : 1,
    tokens: allocation.selectedTokens.map((token) => ({ token, budget: allocation.budget(token), distribution: tokenAmount(allocation.total(token), token), cap: template.track === "performance" ? (token === "grape" ? cycle.performanceGrapeCap : token === "usdc" ? cycle.performanceUsdcCap ?? null : cycle.performanceSolCap ?? null) : token === "grape" ? cycle.meritGrapeCap : cycle.meritUsdcCap })),
    tasks: categories.map((cat) => ({ id: taskIds.get(cat.id)!, name: cat.name, weight: cat.ratio, singleCap: cat.singleCap, multiCap: cat.multiCap, tokenWeights: Object.fromEntries(allocation.selectedTokens.map((token) => [token, cat.tokenRatios?.[token] ?? cat.ratio])) })),
    rows: result.members.map((member, index) => {
      const amounts = Object.fromEntries(allocation.selectedTokens.map((token) => [token, tokenAmount(member[template.track][token], token)]));
      return {
        participant: `Participant ${index + 1}`,
        wallet: Object.values(amounts).some((amount) => Number(amount) > 0) ? member.wallet : "",
        amounts,
        levels: cycle.contributions.filter((row) => row.member === member.id && taskIds.has(row.category)).map((row) => ({ task: taskIds.get(row.category)!, level: row.level })),
      };
    }),
  };
}
export const proposalSnapshotBasis = (cycle: RewardCycle, program: RewardTemplate) => canonical(proposalSnapshotData(cycle, program));
export function validProposalSnapshotRef(value: unknown): value is ProposalSnapshotRef {
  const ref = value as ProposalSnapshotRef;
  try {
    const url = new URL(ref.url);
    return idPattern.test(ref.archiveId) && digest.test(ref.hash) && typeof ref.basis === "string" && ref.basis.length <= MAX_PROPOSAL_SNAPSHOT_BYTES && Number.isSafeInteger(ref.revision) && ref.revision > 0 && typeof ref.period === "string" && ref.period.length <= 20000 && validAddress(ref.author) && Number.isFinite(Date.parse(ref.createdAt)) && !url.username && !url.password && !url.search && !url.hash && url.pathname === `/rewards/snapshot/${ref.archiveId}` && (url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)));
  } catch { return false; }
}
export function currentProposalSnapshot(cycle: RewardCycle, program: RewardTemplate) {
  const ref = cycle.proposalSnapshots?.[program];
  return ref && validProposalSnapshotRef(ref) && ref.period === proposalPeriod(cycle, program) && ref.basis === proposalSnapshotBasis(cycle, program) ? ref : undefined;
}
function message(hash: string) { return encoder.encode(`Grape DAO public proposal worksheet\nRealm: ${GUIDE_REALM}\nSHA-256: ${hash}`); }
function unsigned(snapshot: ProposalSnapshot) {
  const { hash: _hash, signature: _signature, ...payload } = snapshot;
  return payload;
}
export async function createProposalSnapshot(cycle: RewardCycle, program: RewardTemplate, author: string, sign: (bytes: Uint8Array) => Promise<Uint8Array>, now = new Date().toISOString()) {
  const prior = cycle.proposalSnapshots?.[program], data = proposalSnapshotData(cycle, program);
  const parent = prior && validProposalSnapshotRef(prior) && prior.period === data.period ? { archiveId: prior.archiveId, hash: prior.hash, revision: prior.revision } : null;
  const payload = { format: "grape-public-proposal-worksheet" as const, schema: 1 as const, realm: GUIDE_REALM, revision: (parent?.revision ?? 0) + 1, parent, author, createdAt: now, data };
  if (!validAddress(author) || encoder.encode(canonical(payload)).length > MAX_PROPOSAL_SNAPSHOT_BYTES - 300) throw Error("The public worksheet is invalid or too large to publish.");
  const hash = await sha256(canonical(payload));
  return verifyProposalSnapshot({ ...payload, hash, signature: bs58.encode(await sign(message(hash))) });
}
export async function verifyProposalSnapshot(value: unknown): Promise<ProposalSnapshot> {
  const snapshot = value as ProposalSnapshot;
  const exact = (object: object, keys: string[]) => Object.keys(object).sort().join() === keys.sort().join();
  const number = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0;
  const amount = (v: unknown) => typeof v === "string" && /^\d{1,30}(?:\.\d{1,9})?$/.test(v) && Number.isFinite(Number(v));
  const text = (v: unknown) => typeof v === "string" && v.length <= 20000;
  try {
    if (!snapshot || !exact(snapshot, ["format", "schema", "realm", "revision", "parent", "author", "createdAt", "data", "hash", "signature"]) || snapshot.format !== "grape-public-proposal-worksheet" || snapshot.schema !== 1 || snapshot.realm !== GUIDE_REALM || !validAddress(snapshot.author) || !digest.test(snapshot.hash) || !Number.isSafeInteger(snapshot.revision) || snapshot.revision < 1 || !Number.isFinite(Date.parse(snapshot.createdAt)) || encoder.encode(canonical(snapshot)).length > MAX_PROPOSAL_SNAPSHOT_BYTES) throw Error();
    if (snapshot.parent ? (!exact(snapshot.parent, ["archiveId", "hash", "revision"]) || !idPattern.test(snapshot.parent.archiveId) || !digest.test(snapshot.parent.hash) || snapshot.parent.revision < 1 || snapshot.parent.revision + 1 !== snapshot.revision) : snapshot.revision !== 1) throw Error();
    const d = snapshot.data;
    if (!exact(d, ["program", "period", "profile", "calculationVersion", "mode", "months", "tokens", "tasks", "rows"]) || !GUIDE_PROGRAMS.includes(d.program) || !text(d.period) || !["gripv2", "gripv3"].includes(d.profile) || !text(d.calculationVersion) || !["imported-payouts", "recalculated"].includes(d.mode) || !number(d.months) || !Array.isArray(d.tokens) || !Array.isArray(d.tasks) || !Array.isArray(d.rows) || d.tasks.length > 2000 || d.rows.length > 2000) throw Error();
    const tokens = REWARD_TEMPLATES[d.program].tokens as readonly string[];
    if (d.tokens.length !== tokens.length || new Set(d.tokens.map((t) => t.token)).size !== tokens.length || d.tokens.some((t) => !exact(t, ["token", "budget", "distribution", "cap"]) || !tokens.includes(t.token) || !number(t.budget) || !amount(t.distribution) || (t.cap !== null && !number(t.cap)))) throw Error();
    const tasks = new Set(d.tasks.map((t) => t.id));
    if (tasks.size !== d.tasks.length || d.tasks.some((t) => !exact(t, ["id", "name", "weight", "singleCap", "multiCap", "tokenWeights"]) || !/^task-\d+$/.test(t.id) || !text(t.name) || [t.weight, t.singleCap, t.multiCap].some((n) => !number(n) || n > 1) || !exact(t.tokenWeights, [...tokens]) || Object.values(t.tokenWeights).some((n) => !number(n) || n! > 1))) throw Error();
    if (d.rows.some((r, i) => !exact(r, ["participant", "wallet", "amounts", "levels"]) || r.participant !== `Participant ${i + 1}` || (r.wallet !== "" && !validAddress(r.wallet)) || !exact(r.amounts, [...tokens]) || Object.values(r.amounts).some((a) => !amount(a)) || (Object.values(r.amounts).some((a) => Number(a) > 0) && !validAddress(r.wallet)) || !Array.isArray(r.levels) || r.levels.length > d.tasks.length || new Set(r.levels.map((l) => l.task)).size !== r.levels.length || r.levels.some((l) => !exact(l, ["task", "level"]) || !tasks.has(l.task) || !number(l.level) || l.level > 100))) throw Error();
    if (await sha256(canonical(unsigned(snapshot))) !== snapshot.hash) throw Error();
    const key = await crypto.subtle.importKey("raw", Uint8Array.from(bs58.decode(snapshot.author)), { name: "Ed25519" }, false, ["verify"]);
    if (!await crypto.subtle.verify("Ed25519", key, Uint8Array.from(bs58.decode(snapshot.signature)), message(snapshot.hash))) throw Error();
    return snapshot;
  } catch { throw Error("The signed public worksheet could not be verified."); }
}
