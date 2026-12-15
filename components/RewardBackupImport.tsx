"use client";
import { useState } from "react";
import { Upload } from "lucide-react";
import { isGrapeManagerBackup, managerPeriods } from "@/lib/grape-manager-import";
import { parseCycle, type RewardCycle } from "@/lib/rewards";
import { download } from "@/lib/treasury";
import ManagerBackupImport from "./ManagerBackupImport";

export default function RewardBackupImport({ current, onImport, onCancel }: {
  current: RewardCycle;
  onImport: (cycle: RewardCycle) => void;
  onCancel: () => void;
}) {
  const [backup, setBackup] = useState<RewardCycle>();
  const [manager, setManager] = useState<unknown>();
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);

  async function inspect(file: File) {
    setBackup(undefined);
    setManager(undefined);
    setError("");
    setReading(true);
    try {
      if (file.size > 2_000_000) throw Error("Backup exceeds 2 MB.");
      const raw = JSON.parse(await file.text());
      if (isGrapeManagerBackup(raw)) {
        managerPeriods(raw);
        setManager(raw);
      } else setBackup(parseCycle(raw));
    } catch (e) {
      setError(e instanceof SyntaxError ? "Choose a JSON backup from Treasury Ops or Grape Manager." : e instanceof Error ? e.message : "Unable to read this backup.");
    } finally { setReading(false); }
  }

  return <div className="reward-backup-import">
    <div className="rewards-actions">
      <label className="button backup-picker">
        <Upload size={16} /> {reading ? "Reading…" : backup || manager ? "Choose another file" : "Choose JSON file"}
        <input type="file" accept=".json,application/json" disabled={reading} onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void inspect(file);
        }} />
      </label>
      <small>Treasury Ops backup or Grape Manager export · up to 2 MB</small>
    </div>
    {error && <p role="alert">{error}</p>}
    {manager != null && <ManagerBackupImport input={manager} onApply={onImport} onCancel={onCancel}
      onBackup={() => download("grape-rewards-backup.json", JSON.stringify(current, null, 2))} />}
    {backup && <div>
      <p>Performance · {backup.proposalPeriods?.performance || backup.period || "Not set"} · Merit · {backup.proposalPeriods?.merit || backup.period || "Not set"}</p>
      <p>{backup.members.length} members · {backup.contributions.length} contributions. Your current draft stays saved.</p>
      <button className="button primary" onClick={() => onImport(backup)}>Open as separate draft</button>
    </div>}
  </div>;
}
