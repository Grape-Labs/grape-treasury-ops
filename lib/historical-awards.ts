import { periods } from "./governance-conflicts";
import { GRAPE_MINT } from "./membership";
import type { GuideProgram, ProposalGuide } from "./proposal-guides";
import { USDC_MINT } from "./report-history";
import { rewardMonthLabel } from "./reward-period";
import { REWARD_TEMPLATES } from "./reward-proposals";
import { freshCycle, type Amounts } from "./rewards";
import { validAddress } from "./treasury";

type Token = keyof Amounts;
type Payout = Partial<Record<Token, bigint>>;
export type AwardList = {
  wallets: Map<string, Payout>;
  totals: Payout;
  skipped: number;
  monthly: boolean;
  inferred: boolean;
};
const empty = (): AwardList => ({ wallets: new Map(), totals: {}, skipped: 0, monthly: false, inferred: false });
const places = (token: Token) => token === "sol" ? 9 : 6;

export function awardText(raw: bigint | undefined, token: Token) {
  if (raw === undefined) return "—";
  const digits = places(token);
  const value = raw.toString().padStart(digits + 1, "0");
  const fraction = value.slice(-digits).replace(/0+$/, "");
  return value.slice(0, -digits).replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (fraction ? "." + fraction : "");
}

function units(value: string, token: Token) {
  const match = /^(\d{1,20}|\d{1,3}(?:,\d{3}){1,6})(?:\.(\d{1,18}))?$/.exec(value);
  if (!match) return;
  const fraction = (match[2] ?? "").replace(/0+$/, "");
  if (fraction.length > places(token)) return;
  return BigInt(match[1].replaceAll(",", "") + fraction.padEnd(places(token), "0"));
}

function add(list: AwardList, wallet: string, token: Token, amount: bigint) {
  if (!amount) return;
  const row = list.wallets.get(wallet) ?? {};
  row[token] = (row[token] ?? BigInt(0)) + amount;
  list.totals[token] = (list.totals[token] ?? BigInt(0)) + amount;
  list.wallets.set(wallet, row);
}

const cells = (line: string) => line.trim().replace(/^\||\|$/g, "").split("|").map(cell => cell.trim().replace(/[*`]/g, "").trim());

// Accept only explicit wallet/reward tables, never summary, budget or task tables.
export function descriptionAwards(body: string, program: GuideProgram) {
  const list = empty();
  const lines = body.split(/\r?\n/);
  const tokens: readonly Token[] = REWARD_TEMPLATES[program].tokens;
  for (let i = 0; i + 1 < lines.length; i++) {
    if (!lines[i].includes("|")) continue;
    const headers = cells(lines[i]);
    const address = headers.findIndex(h => /^(?:recipient )?wallet(?: address)?$/i.test(h));
    if (address < 0 || !cells(lines[i+1]).every(c => /^:?-{2,}:?$/.test(c))) continue;
    const columns = headers.flatMap((header, index) => {
      if (!/reward|incentive|amount|payout|^(?:usdc|grape|sol)$/i.test(header)) return [];
      const symbol = /\b(grape|usdc|sol)\b/i.exec(header)?.[1].toLowerCase() as Token | undefined;
      const token = symbol ?? (tokens.length === 1 && /^final rewards?(?:\s*\(month\))?$/i.test(header) ? tokens[0] : undefined);
      if (!token || !tokens.includes(token)) return [];
      return [{ index, token, inferred: !symbol, monthly: /\bmonth(?:ly)?\b/i.test(header) }];
    });
    if (!columns.length) continue;
    list.inferred ||= columns.some(c => c.inferred);
    list.monthly ||= columns.some(c => c.monthly);
    i++;
    while (i + 1 < lines.length && lines[i+1].includes("|")) {
      const row = cells(lines[++i]);
      const wallet = row[address] ?? "";
      if (/^(?:grand )?totals?\b/i.test(wallet)) continue;
      if (wallet.length > 44 || !validAddress(wallet)) { list.skipped++; continue; }
      for (const {index, token} of columns) {
        const amount = units(row[index] ?? "", token);
        if (amount === undefined || list.wallets.get(wallet)?.[token] !== undefined) { list.skipped++; continue; }
        add(list, wallet, token, amount);
      }
    }
  }
  return list;
}

export function historicalAwards(guide: ProposalGuide, program: GuideProgram) {
  const description = descriptionAwards(guide.body ?? "", program);
  const options = new Map<number, AwardList>();
  const tokens: readonly Token[] = REWARD_TEMPLATES[program].tokens;
  for (const item of guide.recipients ?? []) {
    const token = item.mint === USDC_MINT ? "usdc" : item.mint === GRAPE_MINT ? "grape" : item.mint === "SOL" ? "sol" : undefined;
    if (!token || !tokens.includes(token)) continue;
    const list = options.get(item.option) ?? empty();
    const amount = units(item.amount, token);
    if (amount === undefined || !validAddress(item.wallet)) list.skipped++;
    else add(list, item.wallet, token, amount);
    options.set(item.option, list);
  }
  return { description, options, tokens };
}

export function compareAwards(instructions: AwardList, description: AwardList, tokens: readonly Token[]) {
  const both = instructions.wallets.size > 0 && description.wallets.size > 0;
  return [...new Set([...instructions.wallets.keys(), ...description.wallets.keys()])].map(wallet => {
    const chain = instructions.wallets.get(wallet);
    const text = description.wallets.get(wallet);
    return { wallet, chain, text, differs: both && tokens.some(t => chain?.[t] !== text?.[t]) };
  }).sort((a,b) => Number(b.differs) - Number(a.differs));
}

// Use past totals as editable budget suggestions only. A transfer conveys no task or score.
export function awardSetup(list: AwardList, program: GuideProgram, title: string) {
  if (!list.wallets.size || list.wallets.size > 2000) throw Error("Choose a list of 1–2,000 recipient wallets.");
  const cycle = freshCycle();
  const template = REWARD_TEMPLATES[program];
  const merit = template.track === "merit";
  const labels = [...periods(title)].filter(label => label.includes(merit ? "-q" : "-m"));
  if (labels.length === 1) {
    const [year, part] = labels[0].split("-");
    cycle.period = merit ? `Q${part.slice(1)} ${year}` : rewardMonthLabel(year + "-" + part.slice(1).padStart(2, "0"));
  }
  cycle.proposalProgram = program;
  cycle.members = [...list.wallets.keys()].map(wallet => ({
    id: crypto.randomUUID(), wallet, name: wallet.slice(0, 6) + "…" + wallet.slice(-5),
  }));
  for (const token of template.tokens) {
    const raw = list.totals[token] ?? BigInt(0);
    if (raw > BigInt(Number.MAX_SAFE_INTEGER)) throw Error("This total is too large to use as a budget safely.");
    cycle[template.track][token] = Number(raw) / 10 ** places(token) / (merit && !list.monthly ? cycle.months : 1);
  }
  return cycle;
}
