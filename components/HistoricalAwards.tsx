"use client";
import { useMemo, useState } from "react";
import { awardSetup, awardText, compareAwards, historicalAwards } from "@/lib/historical-awards";
import type { GuideProgram, ProposalGuide } from "@/lib/proposal-guides";
import type { RewardCycle } from "@/lib/rewards";

export default function HistoricalAwards({ guide, program, disabled, onStart }: {
  guide: ProposalGuide;
  program: GuideProgram;
  disabled: boolean;
  onStart?: (cycle: RewardCycle, guide: ProposalGuide) => void;
}) {
  const { description, options, tokens } = useMemo(() => historicalAwards(guide, program), [guide, program]);
  const [option, setOption] = useState(() => typeof guide.awardSource === "number" && options.has(guide.awardSource) ? guide.awardSource : options.keys().next().value ?? 0);
  const [source, setSource] = useState("");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const instructions = options.get(option);
  const document = guide.descriptionUrl?.startsWith("https://gist.github.com/") ? "Gist" : guide.descriptionUrl?.startsWith("https://gateway.irys.xyz/") ? "Irys" : "Description";
  const lists = [
    { id: "instructions", label: "Instructions", list: instructions },
    { id: "description", label: document, list: description },
  ].flatMap(({id,label,list}) => list?.wallets.size ? [{id,label,list}] : []);
  if (!lists.length) return <p role="status">No supported reward rows found for this program. {guide.recipientNote || "Try a linked worksheet."}</p>;
  const rows = instructions ? compareAwards(instructions, description, tokens)
    : [...description.wallets].map(([wallet, text]) => ({ wallet, text, chain: undefined, differs: false }));
  const differences = rows.filter(row => row.differs).length;
  const visible = rows.filter(row => row.wallet.toLowerCase().includes(search.trim().toLowerCase()));
  const selected = differences ? lists.find(item => item.id === source) : lists[0];
  return <section className="historical-awards" aria-label="Historical rewards">
    <div className="award-heading">
      <h3>Proposed rewards</h3>
      {options.size > 1 && <label>Vote option
        <select value={option} onChange={event => { setOption(Number(event.target.value)); setSource(""); setError(""); }}>
          {[...options.keys()].map(index => <option key={index} value={index}>Option {index + 1}</option>)}
        </select>
      </label>}
      <input type="search" aria-label="Find recipient wallet" placeholder="Find wallet" value={search} onChange={event => setSearch(event.target.value)} />
    </div>
    {guide.awardSource !== undefined && <p>Draft started from {guide.awardSource === "description" ? document : "instructions, option " + (guide.awardSource + 1)}.</p>}
    <div className="award-summaries">
      {lists.map(({id, label, list}) => <div key={id}>
        <strong>{label} · {list.wallets.size} {list.wallets.size === 1 ? "wallet" : "wallets"}</strong>
        <span>{tokens.filter(t => list.totals[t] !== undefined).map(t => awardText(list.totals[t], t) + " " + t.toUpperCase()).join(" · ")}</span>
        {list.inferred && <small>Token inferred from the reward program.</small>}
        {list.monthly && <small>The description labels this column “Month”. Check the budget period.</small>}
        {list.skipped > 0 && <small role="alert">{list.skipped} invalid or duplicate entries omitted.</small>}
      </div>)}
    </div>
    {differences > 0 ? <p className="award-warning">{differences} {differences === 1 ? "wallet differs" : "wallets differ"} between sources. Differences appear first. A dash means no amount was found.</p>
      : lists.length === 2 ? <p className="rewards-ready">Decoded and listed amounts match.</p>
      : <p>{instructions?.wallets.size ? "No comparable reward table in the description." : "No matching transfers decoded. These figures come from the description only."}</p>}
    <div className="award-scroll" tabIndex={0} role="region" aria-label="Recipient amounts">
      <table>
        <thead><tr><th>Recipient wallet</th>{lists.map(({id,label}) => tokens.map(token =>
          <th key={id+token}>{label} · {token.toUpperCase()}</th>))}</tr></thead>
        <tbody>{visible.map(row => <tr key={row.wallet} className={row.differs ? "award-difference" : ""}>
          <td><code>{row.wallet}</code></td>
          {lists.map(({id,label}) => tokens.map(token => <td key={id+token} data-label={label + " · " + token.toUpperCase()}>
            {awardText((id === "instructions" ? row.chain : row.text)?.[token], token)}
          </td>))}
        </tr>)}</tbody>
      </table>
      {!visible.length && <p>No matching wallet.</p>}
    </div>
    <small>{guide.recipientNote || "Proposal amounts do not confirm payment."}</small>
    {onStart && <div className="award-start">
      <p>Copy wallets and suggest a budget from their totals. Scores and payable rewards start empty.</p>
      {differences > 0 && <select aria-label="Reward source for new period" value={source} onChange={event => { setSource(event.target.value); setError(""); }}>
        <option value="">Choose a source</option>
        {lists.map(({id,label,list}) => <option key={id} value={id}>{label} · {list.wallets.size} {list.wallets.size === 1 ? "wallet" : "wallets"}</option>)}
      </select>}
      <button className="button primary" disabled={!selected || disabled} onClick={() => {
        if (!selected) return;
        try {
          const base = awardSetup(selected.list, program, guide.title);
          onStart(base, { ...guide, awardSource: selected.id === "instructions" ? option : "description" });
        } catch (e) { setError(e instanceof Error ? e.message : "Could not start a period."); }
      }}>Use for new period</button>
    </div>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
