import {
  freshCycle,
  parseCycle,
  zero,
  type Amounts,
  type Category,
  type Member,
  type RewardCycle,
} from "./rewards";

import {
  inputFingerprint,
  type ImportedAllocation,
  type SheetImport,
} from "./reward-source";
export type WorkbookGrid = {
  title: string;
  sheets: Record<string, unknown[][]>;
};
const norm = (v: unknown) =>
  String(v ?? "")
    .replace(/[:\s]+/g, " ")
    .trim()
    .toUpperCase();
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const placeholder = (v: string) =>
  !v ||
  /^(SELECT( NAME| DISCORD NAME)?|INPUT_DISCORD_NAME>|DISCORD NAME)$/i.test(v);
const amount = (v: unknown, where: string, allowEmpty = false): number => {
  if ((v === null || v === undefined || v === "") && allowEmpty) return 0;
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 1e15)
    throw Error(
      `${where}: missing, invalid or errored calculated value. Open the sheet in Google Sheets, let it calculate, and download it again.`,
    );
  return v;
};
export function importRewardWorkbook(
  workbook: WorkbookGrid,
  source: string,
): RewardCycle {
  const c = freshCycle();
  c.title = workbook.title;
  c.categories = [];
  const info: SheetImport = {
    source,
    importedAt: new Date().toISOString(),
    profile: "GRIPv2",
    mode: "snapshot",
    fingerprint: "",
    allocations: [],
    totals: { performance: zero(), merit: zero() },
    warnings: [],
    blockers: [],
    sheets: [],
  };
  const find = (name: string) => {
    const entry = Object.entries(workbook.sheets).find(
      ([n]) => norm(n) === norm(name),
    );
    if (!entry)
      throw Error(
        `Missing worksheet: ${name}. Import the complete workbook, not a single-tab CSV.`,
      );
    info.sheets.push(entry[0]);
    return { name: entry[0], rows: entry[1] };
  };
  const results = find("EMISSIONS RESULTS");
  const budgets = results.rows.find((r) => norm(r[0]) === "TOTAL BUDGET");
  const final = results.rows.find((r) => norm(r[0]) === "FINAL REWARDS");
  if (!budgets || !final)
    throw Error(
      "EMISSIONS RESULTS is missing its budget or final rewards row.",
    );
  const b = [1, 2, 3, 4, 5].map((i) =>
    amount(budgets[i], `EMISSIONS RESULTS budget column ${i + 1}`),
  );
  c.performance = { grape: b[0], usdc: b[1], sol: b[2] };
  c.merit = { grape: b[3], usdc: b[4], sol: 0 };
  const months = amount(results.rows[1]?.[5], "EMISSIONS RESULTS F2");
  if (!Number.isInteger(months) || months < 1 || months > 12)
    throw Error("Merit months must be an integer from 1 to 12.");
  c.months = months;
  info.totals = {
    performance: {
      grape: amount(final[1], "Performance total"),
      usdc: amount(final[2], "GUBA total"),
      sol: amount(final[3], "SOL total"),
    },
    merit: {
      grape: amount(final[4], "Merit total"),
      usdc: amount(final[5], "GUBA Merit total"),
      sol: 0,
    },
  };
  const directory = find("GRAPE MEMBERS");
  const byName = new Map<string, Member>();
  const byDiscord = new Map<string, Member>();
  const getMember = (name: string, wallet = "", discord = "") => {
    const key = name.toLowerCase();
    const found = (discord && byDiscord.get(discord)) || byName.get(key);
    if (found) {
      if (wallet && found.wallet && found.wallet !== wallet)
        info.blockers.push(
          `Conflicting wallets for ${name}; resolve them in the source workbook.`,
        );
      if (wallet && !found.wallet) found.wallet = wallet;
      byName.set(key, found);
      if (discord) byDiscord.set(discord, found);
      return found;
    }
    const m = { id: `sheet-member-${c.members.length + 1}`, name, wallet };
    c.members.push(m);
    byName.set(key, m);
    if (discord) byDiscord.set(discord, m);
    return m;
  };
  for (const r of directory.rows) {
    const name = text(r[0]);
    const wallet = text(r[2]);
    if (
      !placeholder(name) &&
      wallet &&
      !wallet.startsWith("#") &&
      norm(name) !== "NAME"
    )
      getMember(name, wallet, String(r[1] ?? ""));
  }
  const refPerform = find("REF PERFORM"),
    refGuba = find("REF GUBA"),
    refMerit = find("REF MERIT"),
    refGubaMerit = find("REF GUBA MERIT");
  const allocations = new Map<string, ImportedAllocation>();
  const readRewards = (
    sheet: typeof refPerform,
    track: "performance" | "merit",
    fields: (keyof Amounts)[],
  ) => {
    const header = sheet.rows.findIndex(
      (r) =>
        r.some((v) => norm(v) === "DISCORD NAME") &&
        r.some((v) => norm(v) === "WALLET ADDRESS"),
    );
    if (header < 0)
      throw Error(`${sheet.name}: member reward headers were not found.`);
    const h = sheet.rows[header].map(norm),
      nameCol = h.indexOf("DISCORD NAME"),
      walletCol = h.indexOf("WALLET ADDRESS");
    const rewardCols = h
      .map((v, i) => (v.includes("FINAL REWARDS") && i > walletCol ? i : -1))
      .filter((i) => i >= 0);
    if (rewardCols.length < fields.length)
      throw Error(`${sheet.name}: reward columns were not found.`);
    for (let i = header + 1; i < sheet.rows.length; i++) {
      const r = sheet.rows[i] ?? [],
        name = text(r[nameCol]);
      if (placeholder(name)) {
        if (
          rewardCols.some(
            (col) => typeof r[col] === "number" && (r[col] as number) > 0,
          )
        )
          info.blockers.push(
            `${sheet.name} row ${i + 1}: rewards have no member.`,
          );
        continue;
      }
      // REF member columns contain only member rows, with category tables alongside them.
      if (norm(name).includes("TOTAL") || name.startsWith("#")) continue;
      const wallet = text(r[walletCol]);
      const m = getMember(
        name,
        wallet.startsWith("#") ? "" : wallet,
        String(r[nameCol + 1] ?? ""),
      );
      const a = allocations.get(m.id) ?? {
        member: m.id,
        performance: zero(),
        merit: zero(),
      };
      fields.forEach((token, j) => {
        a[track][token] += amount(
          r[rewardCols[j]],
          `${sheet.name} row ${i + 1} ${token}`,
          true,
        );
      });
      allocations.set(m.id, a);
    }
    return { header, h };
  };
  readRewards(refPerform, "performance", ["grape"]);
  readRewards(refGuba, "performance", ["usdc", "sol"]);
  readRewards(refMerit, "merit", ["grape"]);
  readRewards(refGubaMerit, "merit", ["usdc"]);
  const gus = Object.keys(workbook.sheets).find((n) => norm(n) === "GUS POOLS");
  if (gus) info.profile = "GRIPv3";
  c.calculationProfile = gus ? "gripv3" : "gripv2";
  const categoryLookup = new Map<string, Category>();
  const readCategories = (
    sheet: typeof refPerform,
    track: "performance" | "merit",
  ) => {
    const header = sheet.rows.findIndex((r) =>
      r.some((v) => /^(TASK|MERIT) (LIST|ID)$/.test(norm(v))),
    );
    if (header < 0)
      throw Error(`${sheet.name}: category headers were not found.`);
    const h = sheet.rows[header].map(norm);
    const nameCol = h.findIndex((v) => /^(TASK|MERIT) LIST$/.test(v)),
      idCol = h.findIndex((v) => /^(TASK|MERIT) ID$/.test(v));
    const poolCol = h.findIndex(
      (v, i) => i > idCol && /^(TOTAL POOL|GRAPE POOLS)$/.test(v),
    );
    if (nameCol < 0 || idCol < 0 || poolCol < 0)
      throw Error(`${sheet.name}: incomplete category table.`);
    for (let i = header + 1; i < sheet.rows.length; i++) {
      const r = sheet.rows[i] ?? [],
        name = text(r[nameCol]),
        id = text(r[idCol]);
      if (!name || !/^G(TASK|MERIT)\d+$/i.test(id)) continue;
      const budget =
        track === "performance"
          ? c.performance.grape
          : c.merit.grape * c.months;
      const pool = amount(r[poolCol], `${sheet.name} category ${id}`, true);
      let ratio = budget ? pool / budget : 0;
      const ratioCol = h.findIndex(
        (v, col) =>
          col > idCol && (v === "TOTAL POOL PERCENTAGE" || v === "POOL RATIO"),
      );
      if (gus && ratioCol >= 0 && typeof r[ratioCol] === "number")
        ratio = r[ratioCol] as number;
      const single = gus ? amount(r[8], `${sheet.name} single cap`, true) : 1;
      const multi = gus ? amount(r[9], `${sheet.name} multi cap`, true) : 1;
      const cat: Category = {
        id,
        name,
        track,
        ratio,
        singleCap: track === "performance" && gus ? single : 1,
        multiCap: track === "performance" && gus ? multi : 1,
      };
      c.categories.push(cat);
      categoryLookup.set(`${track}:${norm(name)}`, cat);
    }
  };
  readCategories(gus ? find(gus) : refPerform, "performance");
  readCategories(refMerit, "merit");
  // Keep the separate USDC/SOL task weights from the legacy REF tables.
  const importTokenWeights = (
    sheet: typeof refPerform,
    track: "performance" | "merit",
    tokens: (keyof Amounts)[],
  ) => {
    const hrow = sheet.rows.findIndex((r) =>
      r.some((v) => /^(TASK|MERIT) ID$/.test(norm(v))),
    );
    if (hrow < 0) return;
    const h = sheet.rows[hrow].map(norm),
      idCol = h.findIndex((v) => /^(TASK|MERIT) ID$/.test(v));
    const poolCols = h
      .map((v, i) => (i > idCol && v === "TOTAL POOL" ? i : -1))
      .filter((i) => i >= 0);
    for (const r of sheet.rows.slice(hrow + 1)) {
      const cat = c.categories.find(
        (cat) => cat.id === text(r[idCol]) && cat.track === track,
      );
      if (!cat) continue;
      tokens.forEach((token, i) => {
        const budget = c[track][token] * (track === "merit" ? c.months : 1);
        if (poolCols[i] !== undefined && budget > 0) {
          const ratio =
            amount(
              r[poolCols[i]],
              `${sheet.name} ${cat.id} ${token} pool`,
              true,
            ) / budget;
          cat.tokenRatios = { ...cat.tokenRatios, [token]: ratio };
        }
      });
    }
  };
  if (!gus) importTokenWeights(refGuba, "performance", ["usdc", "sol"]);
  importTokenWeights(refGubaMerit, "merit", ["usdc"]);
  const readCap = (sheet: typeof refPerform, offset = 1) => {
    for (const r of sheet.rows.slice(0, 15)) {
      const col = r.findIndex((v) => /MAX EMISSION/i.test(String(v)));
      if (col >= 0) return amount(r[col + offset], `${sheet.name} member cap`);
    }
    throw Error(`${sheet.name}: member cap is missing.`);
  };
  c.performanceGrapeCap = readCap(refPerform);
  c.performanceUsdcCap = readCap(refGuba);
  c.performanceSolCap = readCap(refGuba, 2);
  c.meritGrapeCap = readCap(refMerit);
  c.meritUsdcCap = readCap(refGubaMerit);
  const performanceScore = find("SCORE PERFORM & GUBA EMIT"),
    meritScore = find("SCORE MERIT EMIT & GUBA MERIT");
  c.period = [
    text(performanceScore.rows[0]?.[0]),
    text(meritScore.rows[0]?.[0]),
    workbook.title,
  ]
    .filter(Boolean)
    .join(" · ");
  const year = workbook.title.match(/\b20\d{2}\b/)?.[0] ?? "";
  c.proposalPeriods = {
    performance: [text(performanceScore.rows[0]?.[0]), year]
      .filter(Boolean)
      .join(" "),
    merit: [text(meritScore.rows[0]?.[0]), year].filter(Boolean).join(" "),
  };
  let skipped = 0;
  for (const [sheet, track] of [
    [performanceScore, "performance"],
    [meritScore, "merit"],
  ] as const) {
    for (let i = 5; i < sheet.rows.length; i++) {
      const r = sheet.rows[i] ?? [],
        name = text(r[0]),
        task = text(r[1]),
        label = text(r[2]);
      if (placeholder(name)) {
        if (task || label) skipped++;
        continue;
      }
      if (!task && !label) continue;
      const cat = categoryLookup.get(`${track}:${norm(task)}`);
      const level = /^LEVEL \d+ \((\d+)%\)$/.exec(label)?.[1];
      if (
        !cat ||
        level === undefined ||
        ![0, 33, 66, 100].includes(Number(level))
      ) {
        info.blockers.push(
          `${sheet.name} row ${i + 1}: category or score could not be imported.`,
        );
        continue;
      }
      const m = getMember(name);
      c.contributions.push({
        id: `sheet-${track}-${i + 1}`,
        member: m.id,
        category: cat.id,
        level: Number(level),
        importedLevel: Number(level),
        evidence: "",
        importProvenance: `${source} — ${sheet.name}, row ${i + 1}: ${task}, ${label}.`,
        reviewed: false,
      });
    }
  }
  info.allocations = [...allocations.values()];
  for (const track of ["performance", "merit"] as const)
    for (const token of ["grape", "usdc", "sol"] as const) {
      const sum = info.allocations.reduce((n, a) => n + a[track][token], 0),
        expected = info.totals[track][token];
      if (Math.abs(sum - expected) > Math.max(1e-7, Math.abs(expected) * 1e-8))
        info.blockers.push(
          `${track} ${token.toUpperCase()}: member allocations (${sum}) do not reconcile to the sheet total (${expected}).`,
        );
    }
  if (skipped)
    info.warnings.push(
      `${skipped} blank/template score rows were omitted. Original sheet payouts are preserved, including its denominator and rounding rules.`,
    );
  info.warnings.push(
    "Imported payouts use the workbook’s saved calculated values. Formula errors in unrelated tabs are not evaluated. Boosts, recurring payments and proposal rent outside the five reward columns are excluded.",
  );
  info.fingerprint = inputFingerprint(c);
  c.sheetImport = info;
  return parseCycle(c);
}
