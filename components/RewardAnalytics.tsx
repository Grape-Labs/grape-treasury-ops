import { useState } from "react";
import { tokenAmount } from "@/lib/reward-proposals";
import type { Amounts, Contribution, Track, calculateRewards } from "@/lib/rewards";

type Metric = "level3" | "tasks" | keyof Amounts;

export default function RewardAnalytics({ rows, members, tokens, track, payoutsAvailable }: {
  rows: Contribution[];
  members: ReturnType<typeof calculateRewards>["members"];
  tokens: readonly (keyof Amounts)[];
  track: Track;
  payoutsAvailable: boolean;
}) {
  const [sortBy, setSortBy] = useState<Metric>("level3");
  const [showAll, setShowAll] = useState(false);
  const metric = sortBy === "tasks" || sortBy === "level3" || (payoutsAvailable && tokens.includes(sortBy)) ? sortBy : "level3";
  const memberTasks = new Map<string, { tasks: Set<string>; level3: Set<string> }>();
  for (const row of rows) {
    if (row.level <= 0) continue;
    const counts = memberTasks.get(row.member) ?? { tasks: new Set<string>(), level3: new Set<string>() };
    counts.tasks.add(row.category);
    if (row.level === 100) counts.level3.add(row.category);
    memberTasks.set(row.member, counts);
  }
  const ranked = members.map((member) => {
    const counts = memberTasks.get(member.id);
    const tasks = counts?.tasks.size ?? 0;
    const level3 = counts?.level3.size ?? 0;
    const amounts = member[track];
    const score = metric === "tasks" ? tasks : metric === "level3" ? level3 : Number(tokenAmount(amounts[metric], metric));
    return { member, tasks, level3, amounts, score };
  }).filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.member.name.localeCompare(b.member.name) || a.member.id.localeCompare(b.member.id));
  const shown = showAll ? ranked : ranked.filter((entry) => entry.score >= (ranked[4]?.score ?? 0));
  let rank = 0;
  return <section className="reward-analytics">
    <div className="rewards-section-title">
      <div>
        <h3>Top contributors</h3>
        <p>{memberTasks.size} contributing members · {new Set(rows.filter((row) => row.level > 0).map((row) => row.category)).size} tasks with contributions</p>
      </div>
      <label>Rank by
        <select value={metric} onChange={(event) => { setSortBy(event.target.value as Metric); setShowAll(false); }}>
          <option value="level3">Most Level 3 tasks</option>
          <option value="tasks">Most tasks contributed to</option>
          {payoutsAvailable && tokens.map((token) => <option key={token} value={token}>Highest {token.toUpperCase()} reward</option>)}
        </select>
      </label>
    </div>
    {shown.length > 0 ? <div className="rewards-table-wrap">
      <table aria-label="Contributor rankings">
        <thead><tr><th>Rank</th><th>Member</th><th>Level 3 tasks</th><th>Tasks at Level 1–3</th>
          {payoutsAvailable && tokens.map((token) => <th key={token}>{token.toUpperCase()} reward</th>)}
        </tr></thead>
        <tbody>{shown.map((entry, index) => {
          if (!index || entry.score !== shown[index - 1].score) rank = index + 1;
          return <tr key={entry.member.id}><td>{rank}</td><th scope="row">{entry.member.name}</th><td>{entry.level3}</td><td>{entry.tasks}</td>
            {payoutsAvailable && tokens.map((token) => <td key={token}>{Number(tokenAmount(entry.amounts[token], token)).toLocaleString(undefined, { maximumFractionDigits: 9 })}</td>)}
          </tr>;
        })}</tbody>
      </table>
    </div> : <p>{metric === "level3" ? "No Level 3 tasks yet. Choose another ranking to see other contributions." : metric === "tasks" ? "Assign a contribution level to see members here." : `No ${metric.toUpperCase()} rewards in this proposal yet.`}</p>}
    {(shown.length < ranked.length || showAll) && <button className="button" onClick={() => setShowAll(!showAll)}>
      {showAll ? "Show leaders" : `Show all ${ranked.length} members`}
    </button>}
  </section>;
}
