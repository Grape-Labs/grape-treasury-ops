import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { fetchProposalSnapshot } from "@/lib/server/proposal-snapshots";
import { REWARD_TEMPLATES } from "@/lib/reward-proposals";
import styles from "./snapshot.module.css";

const load = cache(fetchProposalSnapshot);
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  if (!/^[\w-]{43}$/.test(id)) return { title: "Proposal worksheet | Grape Treasury OPS" };
  try {
    const snapshot = await load(id);
    const title = `${snapshot.data.period} · ${REWARD_TEMPLATES[snapshot.data.program].label} worksheet`;
    return { title: `${title} | Grape Treasury OPS`, description: `Signed proposal worksheet, revision ${snapshot.revision}. Review budgets, scoring and recipient rewards.`, openGraph: { title, description: "A permanent public review copy of the worksheet behind this Grape DAO proposal.", url: `/rewards/snapshot/${id}` } };
  } catch { return { title: "Proposal worksheet | Grape Treasury OPS" }; }
}
export default async function ProposalWorksheetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[\w-]{43}$/.test(id)) notFound();
  let snapshot;
  try { snapshot = await load(id); }
  catch { return <main className={styles.page}><a href="/">Grape Treasury OPS</a><h1>Worksheet not available yet</h1><p>The upload may still be reaching the archive gateways, or its signed contents could not be verified.</p><a className="button" href={`/rewards/snapshot/${id}`}>Retry worksheet</a></main>; }
  const d = snapshot.data, template = REWARD_TEMPLATES[d.program];
  const recipients = d.rows.filter((row) => row.wallet);
  const scores = d.rows.flatMap((row) => row.levels.map((level) => ({ participant: row.participant, ...level })));
  const taskNames = new Map(d.tasks.map((task) => [task.id, task.name]));
  return <main className={styles.page}>
    <header className={styles.header}><a className={styles.brand} href="/"><img src="/grape-logo.png" alt="Grape" width={38} height={38} />Grape Treasury OPS</a><span>Public proposal worksheet</span></header>
    <div className={styles.heading}><span className="eyebrow">{template.label} · revision {snapshot.revision}</span><h1>{d.period}</h1><p>A fixed review copy of the worksheet behind this proposal. Member names, Discord IDs and work notes are excluded.</p></div>
    <section className={styles.panel}><h2>Budget & rewards</h2><p>{d.profile.toUpperCase()} · {d.mode === "imported-payouts" ? "Saved imported payouts" : "App-calculated rewards"} · {d.months} {d.months === 1 ? "month" : "months"} · {recipients.length} recipient wallets</p><div className={styles.table}><table><thead><tr><th>Token</th><th>Period budget</th><th>Proposed rewards</th><th>Member cap</th></tr></thead><tbody>{d.tokens.map((token) => <tr key={token.token}><th>{token.token.toUpperCase()}</th><td>{token.budget.toLocaleString("en-US", { maximumFractionDigits: 9 })}</td><td>{token.distribution}</td><td>{token.cap ?? "None"}</td></tr>)}</tbody></table></div></section>
    <section className={styles.panel}><h2>Recipient rewards</h2><div className={styles.table}><table><thead><tr><th>Participant</th><th>Wallet</th>{d.tokens.map((token) => <th key={token.token}>{token.token.toUpperCase()}</th>)}</tr></thead><tbody>{recipients.map((row) => <tr key={row.participant}><td>{row.participant}</td><td className={styles.wallet}>{row.wallet}</td>{d.tokens.map((token) => <td key={token.token}>{row.amounts[token.token]}</td>)}</tr>)}</tbody></table></div></section>
    <section className={styles.panel}><h2>Tasks & allocation rules</h2><div className={styles.table}><table><thead><tr><th>Task</th>{d.tokens.map((token) => <th key={token.token}>{token.token.toUpperCase()} weight</th>)}{template.track === "performance" && d.profile === "gripv3" && <><th>Single cap</th><th>Shared cap</th></>}</tr></thead><tbody>{d.tasks.map((task) => <tr key={task.id}><th>{task.name}</th>{d.tokens.map((token) => <td key={token.token}>{((task.tokenWeights[token.token] ?? task.weight) * 100).toFixed(4)}%</td>)}{template.track === "performance" && d.profile === "gripv3" && <><td>{(task.singleCap * 100).toFixed(2)}%</td><td>{(task.multiCap * 100).toFixed(2)}%</td></>}</tr>)}</tbody></table></div></section>
    <details className={styles.panel}><summary>Scoring worksheet · {scores.length} rows</summary><p>Participants use anonymous labels. Zero-score rows remain included where required by the calculation rules.</p><div className={styles.table}><table><thead><tr><th>Participant</th><th>Task</th><th>Level</th></tr></thead><tbody>{scores.slice(0, 10000).map((score, index) => <tr key={index}><td>{score.participant}</td><td>{taskNames.get(score.task)}</td><td>{score.level}%</td></tr>)}</tbody></table></div>{scores.length > 10000 && <p>Showing the first 10,000 rows. The signed JSON below contains every row.</p>}</details>
    <details className={styles.panel}><summary>Signed snapshot record</summary><p>Signed author wallet: <code>{snapshot.author}</code></p><p>Author-declared time: {snapshot.createdAt}. A signature records authorship; it is not DAO approval or proof of permanent settlement.</p><p>Content SHA-256: <code>{snapshot.hash}</code></p><p>Calculation release: {d.calculationVersion}</p>{snapshot.parent && <a href={`/rewards/snapshot/${snapshot.parent.archiveId}`}>View previous worksheet · revision {snapshot.parent.revision}</a>}<p><a href={`https://arweave.net/${id}`} target="_blank" rel="noopener noreferrer">Open signed worksheet JSON ↗</a></p></details>
    <footer className={styles.footer}><p>This snapshot stays unchanged. A newer worksheet is saved as a new revision with its own link.</p><a href="/">Open DAO workspace →</a></footer>
  </main>;
}
