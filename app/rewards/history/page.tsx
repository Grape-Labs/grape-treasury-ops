import { REWARD_TEMPLATES } from "@/lib/reward-proposals";
import { proposalSnapshotHistory } from "@/lib/server/proposal-snapshot-history";
import styles from "../snapshot/[id]/snapshot.module.css";

export const metadata = { title: "Reward snapshot history | Grape Treasury OPS" };

export default async function HistoryPage({ searchParams }: {
  searchParams: Promise<{ after?: string }>;
}) {
  const { after } = await searchParams;
  const page = await proposalSnapshotHistory(after).catch(() => null);
  const retryUrl = after ? "/rewards/history?after=" + encodeURIComponent(after) : "/rewards/history";
  return <main className={styles.page}>
    <a href="/">← Treasury workspace</a>
    <header className={styles.heading}>
      <h1>Reward snapshot history</h1>
      <p>Published worksheets, newest indexed uploads first. Each revision opens the signed figures for that period. DAO approval is recorded separately in governance.</p>
    </header>
    {page ? <section className={styles.panel}>
      {page.entries.length ? <div className={styles.table}><table>
        <thead><tr><th>Period</th><th>Reward program</th><th>Revision</th><th>Signed by</th></tr></thead>
        <tbody>{page.entries.map(({ id, snapshot }) => <tr key={id}>
          {snapshot ? <>
            <td><a href={`/rewards/snapshot/${id}`}>{snapshot.period} ↗</a></td><td>{REWARD_TEMPLATES[snapshot.program].label}</td>
            <td>{snapshot.revision}</td><td title={snapshot.author}>{snapshot.author.slice(0, 5)}…{snapshot.author.slice(-5)}</td>
          </> : <td colSpan={4}><a href={`/rewards/snapshot/${id}`}>Retry worksheet {id.slice(0, 8)}…</a> · Verification unavailable</td>}
        </tr>)}</tbody>
      </table></div> : <p>No public snapshots indexed on this page.</p>}
      {page.next && <a className="button" href={`/rewards/history?after=${encodeURIComponent(page.next)}`}>Older snapshots →</a>}
    </section> : <p>The archive index could not be loaded. <a className="button" href={retryUrl}>Retry history</a></p>}
  </main>;
}
