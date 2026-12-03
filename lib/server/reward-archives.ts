import {
  isEncryptedRewardVersion,
  validateEncryptedRewardVersion,
  MAX_ENCRYPTED_VERSION_BYTES,
} from "../reward-encryption";
import {
  VERSION_APP,
  MAX_VERSION_BYTES,
  verifyRewardVersion,
} from "../reward-versions";
import { GUIDE_REALM } from "../proposal-guides";
import { boundedBytes } from "./reward-workbook";
export const archiveId = (value: string) => {
  const match =
    /^(?:https:\/\/(?:arweave\.net|turbo-gateway\.com)\/)?([\w-]{43})$/.exec(
      value.trim(),
    );
  if (!match)
    throw Error("Paste an Arweave version package ID or its arweave.net URL.");
  return match[1];
};
export async function fetchRewardArchive(value: string) {
  const id = archiveId(value);
  for (const gateway of ["https://arweave.net", "https://turbo-gateway.com"]) {
    try {
      const response = await fetch(`${gateway}/${id}`, {
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) continue;
      const bytes = await boundedBytes(
        response.body,
        MAX_ENCRYPTED_VERSION_BYTES,
      );
      const payload = JSON.parse(bytes.toString("utf8"));
      if (isEncryptedRewardVersion(payload))
        return { id, envelope: validateEncryptedRewardVersion(payload) };
      if (bytes.length > MAX_VERSION_BYTES)
        throw Error("Version is too large.");
      return { id, version: await verifyRewardVersion(payload) };
    } catch {
      /* Another gateway may have propagated this data item. */
    }
  }
  throw Error(
    "A valid signed version could not be retrieved. It may still be propagating; retry later or import the downloaded package.",
  );
}
export async function findRewardArchives(cycleId?: string) {
  if (cycleId && !/^[a-zA-Z0-9-]{8,100}$/.test(cycleId))
    throw Error("Invalid cycle ID.");
  const tags = [
    { name: "App-Name", values: [VERSION_APP] },
    { name: "Entity-Type", values: ["reward-version"] },
    { name: "Realm", values: [GUIDE_REALM] },
    ...(cycleId ? [{ name: "Cycle-Id", values: [cycleId] }] : []),
  ];
  const response = await fetch("https://arweave.net/graphql", {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(12000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      query:
        "query($tags: [TagFilter!]) { transactions(first: 25, sort: HEIGHT_DESC, tags: $tags) { edges { node { id tags { name value } block { height } } } } }",
      variables: { tags },
    }),
  });
  if (!response.ok) throw Error("Arweave version lookup is unavailable.");
  const payload = JSON.parse(
    (await boundedBytes(response.body, 200000)).toString("utf8"),
  );
  if (payload.errors || !Array.isArray(payload.data?.transactions?.edges))
    throw Error("Arweave version lookup is unavailable.");
  return payload.data.transactions.edges.slice(0, 25).flatMap(
    ({
      node,
    }: {
      node: {
        id: string;
        tags: { name: string; value: string }[];
        block: { height: number } | null;
      };
    }) => {
      if (!node || !/^[\w-]{43}$/.test(node.id) || !Array.isArray(node.tags))
        return [];
      const tag = (name: string) =>
        node.tags.find((t) => t.name === name)?.value?.slice(0, 150) ?? "";
      return [
        {
          id: node.id,
          cycleId: tag("Cycle-Id"),
          revision: tag("Revision"),
          author: tag("Author-Wallet"),
          hash: tag("Version-Hash"),
          height: node.block?.height ?? null,
        },
      ];
    },
  );
}
