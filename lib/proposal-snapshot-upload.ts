import { archiveClient, encryptedUploadQuote, ArchivePaymentRequired, ArchiveQuoteChanged, type EncryptedArchiveQuote } from "./reward-archive-upload";
import { canonical, VERSION_APP } from "./reward-versions";
import { verifyProposalSnapshot, type ProposalSnapshot } from "./proposal-snapshot";
const tags = () => [{ name: "App-Name", value: VERSION_APP }, { name: "Entity-Type", value: "public-proposal-worksheet" }, { name: "Content-Type", value: "application/json" }];
export async function quoteProposalSnapshot(snapshot: ProposalSnapshot, wallet: string, sign: (bytes: Uint8Array) => Promise<Uint8Array>): Promise<EncryptedArchiveQuote> {
  await verifyProposalSnapshot(snapshot);
  const client = await archiveClient(wallet, sign);
  const quote = await encryptedUploadQuote(client, client.getDataItemSize({ data: canonical(snapshot), tags: tags() }));
  if (quote.winc === "0") return { ...quote, estimatedUsd: 0 };
  try {
    const response = await fetch("https://payment.ardrive.io/v1/rates", { signal: AbortSignal.timeout(5000), cache: "no-store", redirect: "error" });
    if (response.ok) {
      const rates = await response.json();
      const units = Number(rates.winc), usd = rates.fiat?.usd;
      if (Number.isFinite(units) && units > 0 && typeof usd === "number" && Number.isFinite(usd) && usd > 0) return { ...quote, estimatedUsd: Number(quote.winc) / units * usd };
    }
  } catch { /* The exact credit quote remains usable without a fiat conversion. */ }
  return quote;
}
export async function uploadProposalSnapshot(snapshot: ProposalSnapshot, wallet: string, sign: (bytes: Uint8Array) => Promise<Uint8Array>, approvedWinc: string) {
  await verifyProposalSnapshot(snapshot);
  const client = await archiveClient(wallet, sign);
  const quote = await encryptedUploadQuote(client, client.getDataItemSize({ data: canonical(snapshot), tags: tags() }));
  if (!/^\d+$/.test(approvedWinc) || BigInt(quote.winc) > BigInt(approvedWinc)) throw new ArchiveQuoteChanged();
  if (quote.canUpload === false) throw new ArchivePaymentRequired();
  try {
    const result = await client.upload({ data: canonical(snapshot), tags: tags() });
    if (!/^[\w-]{43}$/.test(result.id)) throw Error("No valid upload receipt was returned.");
    return result.id;
  } catch (error) {
    if ((error as { status?: number })?.status === 402) throw new ArchivePaymentRequired();
    throw error;
  }
}
