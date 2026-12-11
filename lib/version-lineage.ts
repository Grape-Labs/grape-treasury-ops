export type VersionLineage = {
  cycleId: string;
  revision: number;
  hash: string;
  arweaveId?: string;
  periodKey?: string;
};
export function validLineage(value: unknown): value is VersionLineage {
  const v = value as VersionLineage;
  return (
    !!v &&
    typeof v.cycleId === "string" &&
    /^[a-zA-Z0-9-]{8,100}$/.test(v.cycleId) &&
    Number.isSafeInteger(v.revision) &&
    v.revision > 0 &&
    /^[a-f0-9]{64}$/.test(v.hash) &&
    (v.periodKey === undefined || /^[a-f0-9]{64}$/.test(v.periodKey)) &&
    (v.arweaveId === undefined || /^[\w-]{43}$/.test(v.arweaveId))
  );
}
