export const VINE_PROGRAM = "V1NE6WCWJPRiVFq5DtaN8p87M9DmmUd2zQuVbvLgQwX";
export const VINE_DASHBOARD =
  "https://reputation.governance.so/dao/By2sVGZXwfQq6rAiAM3rNPJ9iQfb5e2QhnF4YjJ4Bip";
export type VineAward = {
  wallet: string;
  date: string;
  signature: string;
  slot: number;
};
export type VineAttendancePage = {
  awards: VineAward[];
  scanned: number;
  unavailable: number;
  complete: boolean;
  nextCursor: string | null;
};
