import { Fragment, useState } from "react";
import { tokenAmount } from "@/lib/reward-proposals";
import type { Amounts, Category, Track, calculateRewards } from "@/lib/rewards";

type Metric = "level3" | "tasks" | keyof Amounts;

function formatReward(amount: number, token: keyof Amounts, compact = false) {
  const value = Number(tokenAmount(amount, token));
  const digits = compact ? (token === "sol" ? 4 : 2) : (token === "sol" ? 9 : 6);
  if (compact && value > 0 && value < 10 ** -digits) return `<${(10 ** -digits).toFixed(digits)}`;
  return value.toLocaleString(undefined, { maximumFractionDigits: digits });
}

export default function RewardAnalytics({ rows, members, tokens, track, payoutsAvailable, categories, calculated, pendingTaskCount, onReviewPending }: {
  rows: ReturnType<typeof calculateRewards>["rows"];
  categories: Category[];
  calculated: boolean;
  pendingTaskCount: number;
  onReviewPending: () => void;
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
  const [expanded, setExpanded] = useState<string | null>(null);
  const expandedRows = rows.filter((row) => row.member === expanded);
  const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
  const allocationTotal = metric === "tasks" || metric === "level3" ? 0 : ranked.reduce((sum, entry) => sum + entry.score, 0);
  let rank = 0;
  return <section className="reward-analytics">
    <div className="rewards-section-title">
      <div>
        <h3>Top contributors</h3>
        <p>{memberTasks.size} contributing members · {new Set(rows.filter((row) => row.level > 0).map((row) => row.category)).size} tasks with contributions
          {pendingTaskCount === 0 ? " · 0 tasks pending review" : <> · <button className="text-button" onClick={onReviewPending}>
            {pendingTaskCount} {pendingTaskCount === 1 ? "task needs" : "tasks need"} review
          </button></>}
        </p>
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
        <thead><tr><th>Rank</th><th>Member</th><th>Level 3 / credited tasks</th>
          {payoutsAvailable && tokens.map((token) => <th key={token}>{token.toUpperCase()} reward</th>)}
        </tr></thead>
        <tbody>{shown.map((entry, index) => {
          if (!index || entry.score !== shown[index - 1].score) rank = index + 1;
          const open = expanded === entry.member.id;
          return <Fragment key={entry.member.id}>
            <tr>
              <td>{rank}</td>
              <th scope="row"><button type="button" className="analytics-member" aria-expanded={open}
                onClick={() => setExpanded(open ? null : entry.member.id)}>
                <span aria-hidden="true">{open ? "▾" : "▸"}</span> {entry.member.name}
              </button></th>
              <td>{entry.level3} of {entry.tasks}</td>
              {payoutsAvailable && tokens.map((token) => <td key={token}>
                {formatReward(entry.amounts[token], token, true)}
                {metric === token && allocationTotal > 0 && <small> · {(entry.score / allocationTotal).toLocaleString(undefined, { style: "percent", maximumFractionDigits: 1 })}</small>}
              </td>)}
            </tr>
            {open && <tr><td colSpan={3 + (payoutsAvailable ? tokens.length : 0)}>
              <div className="analytics-breakdown">
                {expandedRows.length > 0 && <table aria-label={`Task shares before caps for ${entry.member.name}`}>
                    <caption>{calculated ? "Task shares before member caps" : "Recorded contribution levels"}</caption>
                    <thead><tr><th>Task</th><th>Level</th>{calculated && tokens.map((token) => <th key={token}>{token.toUpperCase()}</th>)}</tr></thead>
                    <tbody>{expandedRows.map((row) => <tr key={row.id}>
                      <th scope="row">{categoryNames.get(row.category)}</th>
                      <td>{Math.round(row.level * 3 / 100)}</td>
                      {calculated && tokens.map((token) => <td key={token}>{formatReward(row.amount[token], token)}</td>)}
                    </tr>)}</tbody>
                  </table>}
                  {calculated && tokens.map((token) => {
                    const beforeCap = expandedRows.reduce((sum, row) => sum + row.amount[token], 0);
                    const reduction = beforeCap - entry.amounts[token];
                    return Number(tokenAmount(reduction, token)) > 0 && <p key={token}>
                      Member cap reduced {token.toUpperCase()} by {formatReward(reduction, token)}.
                    </p>;
                  })}
                {!calculated && <p>The imported worksheet has no per-task payout breakdown.</p>}
                {payoutsAvailable && <strong>{calculated ? "Proposal total" : "Saved payout"} · {tokens.map((token) =>
                  `${formatReward(entry.amounts[token], token)} ${token.toUpperCase()}`
                ).join(" · ")}</strong>}
              </div>
            </td></tr>}
          </Fragment>;
        })}</tbody>
      </table>
    </div> : <p>{metric === "level3" ? "No Level 3 tasks yet. Choose another ranking to see other contributions." : metric === "tasks" ? "Assign a contribution level to see members here." : `No ${metric.toUpperCase()} rewards in this proposal yet.`}</p>}
    {(shown.length < ranked.length || showAll) && <button className="button" onClick={() => setShowAll(!showAll)}>
      {showAll ? "Show leaders" : `Show all ${ranked.length} members`}
    </button>}
  </section>;
}
