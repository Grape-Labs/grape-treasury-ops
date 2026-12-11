"use client";
import { useEffect, useRef, useState } from "react";
import { Download, Upload, History, ExternalLink, Copy } from "lucide-react";
import PrivateRewardArchive, {
  type EncryptedImport,
} from "./PrivateRewardArchive";
import {
  isEncryptedRewardVersion,
  validateEncryptedRewardVersion,
  MAX_ENCRYPTED_VERSION_BYTES,
} from "@/lib/reward-encryption";
import { useWallet } from "./WalletProvider";
import { type RewardCycle, parseCycle } from "@/lib/rewards";
import { streamProposalIssues } from "@/lib/reward-proposals";
import {
  CALCULATION_VERSION,
  canonical,
  createRewardVersion,
  verifyRewardVersion,
  restoreRewardVersion,
  compareVersionCycles,
  MAX_VERSION_BYTES,
  type RewardVersion,
  type VersionReceipt,
  type VersionLineage,
} from "@/lib/reward-versions";
import {
  archiveQuote,
  publishRewardArchive,
} from "@/lib/reward-archive-upload";
import { download } from "@/lib/treasury";
const STORAGE = "grape-treasury-ops:reward-versions:v1";
type Entry = {
  version: RewardVersion;
  receipt?: VersionReceipt;
  encryptedArchiveId?: string;
};
type Remote = {
  id: string;
  cycleId: string;
  revision: string;
  author: string;
  hash: string;
  height: number | null;
};
export default function RewardVersions({
  cycle,
  onRestore,
  onLineage,
}: {
  cycle: RewardCycle;
  onRestore: (cycle: RewardCycle) => void;
  onLineage: (lineage: VersionLineage) => void;
}) {
  const { account, signMessage } = useWallet();
  const [entries, setEntries] = useState<Entry[]>([]),
    [loaded, setLoaded] = useState(false),
    [selected, setSelected] = useState("");
  const [pending, setPending] = useState(false),
    [message, setMessage] = useState(""),
    [link, setLink] = useState("");
  const [remotes, setRemotes] = useState<Remote[]>([]),
    [consent, setConsent] = useState(false);
  const [quote, setQuote] = useState<{
    hash: string;
    winc: string;
    bytes: number;
  } | null>(null);
  const [encryptedImport, setEncryptedImport] =
    useState<EncryptedImport | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const entry = entries.find((e) => e.version.hash === selected);
  const issues = streamProposalIssues(cycle, cycle.proposalProgram ?? "grip");
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const raw = JSON.parse(localStorage.getItem(STORAGE) ?? "[]");
        if (!Array.isArray(raw) || raw.length > 20) throw Error();
        const values: Entry[] = [];
        for (const candidate of raw) {
          const version = await verifyRewardVersion(candidate.version);
          const receipt = candidate.receipt;
          if (
            receipt &&
            (receipt.hash !== version.hash ||
              !/^[\w-]{43}$/.test(receipt.archiveId) ||
              (receipt.proposalId && !/^[\w-]{43}$/.test(receipt.proposalId)))
          )
            throw Error();
          if (
            candidate.encryptedArchiveId &&
            !/^[\w-]{43}$/.test(candidate.encryptedArchiveId)
          )
            throw Error();
          values.push({
            version,
            ...(receipt ? { receipt } : {}),
            ...(candidate.encryptedArchiveId
              ? { encryptedArchiveId: candidate.encryptedArchiveId }
              : {}),
          });
        }
        if (active) {
          setEntries(values);
          setSelected(values[0]?.version.hash ?? "");
        }
      } catch {
        if (active)
          setMessage(
            "Saved version history could not be verified. Import a downloaded signed package; existing storage has not been overwritten.",
          );
      } finally {
        if (active) setLoaded(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);
  function store(next: Entry[]) {
    const retained = next.slice(0, 20);
    try {
      localStorage.setItem(STORAGE, JSON.stringify(retained));
    } catch {
      throw Error(
        "Browser version storage is full or unavailable. Download the signed version package before leaving this page.",
      );
    }
    setEntries(retained);
  }
  function remember(
    version: RewardVersion,
    receipt?: VersionReceipt,
    encryptedArchiveId?: string,
  ) {
    const existing = entries.find((e) => e.version.hash === version.hash);
    const next = [
      {
        version,
        receipt: receipt ?? existing?.receipt,
        encryptedArchiveId: encryptedArchiveId ?? existing?.encryptedArchiveId,
      },
      ...entries.filter((e) => e.version.hash !== version.hash),
    ];
    // Keep a downloadable copy in memory even if browser persistence fails.
    setEntries(next.slice(0, 20));
    setSelected(version.hash);
    store(next);
  }
  async function save(stage: "draft" | "frozen") {
    if (!account) return;
    setPending(true);
    setMessage("");
    try {
      const version = await createRewardVersion(
        cycle,
        account.address,
        stage,
        signMessage,
      );
      remember(version);
      onLineage({
        cycleId: version.manifest.cycleId,
        revision: version.manifest.revision,
        hash: version.hash,
        periodKey: version.manifest.periodKey,
      });
      setMessage(
        `${stage === "frozen" ? "Frozen" : "Draft"} version ${version.manifest.revision} signed and saved in this browser. Download or publish it to keep a copy outside this browser.`,
      );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Unable to save version.",
      );
    } finally {
      setPending(false);
    }
  }
  async function loadRemote(id: string) {
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/rewards/versions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error);
      if (data.envelope) {
        setEncryptedImport({
          id: data.id,
          envelope: validateEncryptedRewardVersion(data.envelope),
        });
        setMessage(
          "Encrypted package loaded. Use its recovery key in Encrypted backup & recovery below.",
        );
        return;
      }
      const version = await verifyRewardVersion(data.version);
      remember(version, {
        ...entries.find((e) => e.version.hash === version.hash)?.receipt,
        hash: version.hash,
        archiveId: data.id,
        status: "verified",
      });
      setMessage(
        "Version files and author signature verified. Preview changes below before restoring. Gateway retrieval does not establish on-chain settlement.",
      );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Unable to load version.",
      );
    } finally {
      setPending(false);
    }
  }
  async function browse() {
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/rewards/versions", {
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error);
      setRemotes(data.versions);
      setMessage(
        "These indexed candidates are not endorsements. Load a version to verify its files and author signature; check the linked governance proposal for DAO approval.",
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Shared version lookup unavailable.",
      );
    } finally {
      setPending(false);
    }
  }
  async function quoteUpload() {
    if (!entry || !account) return;
    setPending(true);
    setMessage("");
    try {
      setQuote({
        hash: entry.version.hash,
        ...(await archiveQuote(entry.version, account.address, signMessage)),
      });
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to estimate upload cost.",
      );
    } finally {
      setPending(false);
    }
  }
  async function publish() {
    if (!entry || !account || !consent || quote?.hash !== entry.version.hash)
      return;
    setPending(true);
    setMessage("");
    try {
      let latest = entry.receipt;
      const receipt = await publishRewardArchive(
        entry.version,
        account.address,
        signMessage,
        (value) => {
          latest = value;
          // Persist each successful upload before attempting the next file.
          remember(entry.version, value);
          if (cycle.versionLineage?.hash === value.hash)
            onLineage({ ...cycle.versionLineage, arweaveId: value.archiveId });
        },
        entry.receipt,
      );
      if (latest) remember(entry.version, receipt);
      setMessage(
        "Upload service accepted the permanent archive and proposal document. Keep these IDs while Arweave settlement and indexing complete; use Verify archive to check retrieval. This does not submit a governance proposal.",
      );
      setQuote(null);
      setConsent(false);
    } catch (error) {
      setMessage(
        `${error instanceof Error ? error.message : "Upload did not complete."} Keep any returned archive ID. If an ID was not returned, the request may still have reached the service; check before retrying. Turbo credits may be needed at console.ar.io/topup.`,
      );
    } finally {
      setPending(false);
    }
  }
  const savedCycle = entry
    ? parseCycle(JSON.parse(entry.version.files["cycle.json"]))
    : null;
  const changes = savedCycle ? compareVersionCycles(savedCycle, cycle) : [];
  return (
    <details className="panel rewards-panel rewards-version-panel">
      <summary>
        <History size={17} /> Versions & permanent archive
      </summary>
      <p>
        Save a signed version of the reward inputs and proposal. Freeze after
        review to include the exact token batch files. Published Arweave copies
        remain independent of GitHub accounts.
      </p>
      <p className="rewards-ready">
        For Discord identities and member-to-wallet mappings, use Encrypted
        backup & recovery. Public package exports and Gists are readable copies.
      </p>
      <div className="rewards-actions">
        <button
          className="button"
          disabled={pending || !loaded || !account}
          onClick={() => void save("draft")}
        >
          Save signed draft version
        </button>
        <button
          className="button primary"
          disabled={pending || !loaded || !account || issues.length > 0}
          onClick={() => void save("frozen")}
        >
          Freeze reviewed version
        </button>
        <button
          className="button"
          disabled={pending || !loaded}
          onClick={() => file.current?.click()}
        >
          <Upload size={15} />
          Import signed package
        </button>
        <button
          className="button"
          disabled={pending}
          onClick={() => void browse()}
        >
          Browse DAO archives
        </button>
      </div>
      {issues.length > 0 && (
        <small>
          Complete the proposal review to freeze a version. Draft versions can
          be saved at any time.
        </small>
      )}
      <p>
        Local history keeps the latest 20 saved versions. It is not shared
        storage. Revision numbers can branch; a higher number alone does not
        establish DAO approval.
      </p>
      <input
        ref={file}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={async (event) => {
          const upload = event.target.files?.[0];
          if (!upload) return;
          setPending(true);
          try {
            if (upload.size > MAX_ENCRYPTED_VERSION_BYTES)
              throw Error("Version package is too large.");
            const payload = JSON.parse(await upload.text());
            if (isEncryptedRewardVersion(payload)) {
              setEncryptedImport({
                envelope: validateEncryptedRewardVersion(payload),
              });
              setMessage(
                "Encrypted package loaded. Add its recovery key below.",
              );
              return;
            }
            remember(await verifyRewardVersion(payload));
            setMessage(
              "Signed package verified and loaded. Review the comparison before restoring.",
            );
          } catch (error) {
            setMessage(
              error instanceof Error
                ? error.message
                : "Unable to import version.",
            );
          } finally {
            setPending(false);
            event.target.value = "";
          }
        }}
      />
      <form
        className="rewards-proposal-link-form"
        onSubmit={(event) => {
          event.preventDefault();
          void loadRemote(link);
        }}
      >
        <label>
          Load an Arweave version package
          <input
            value={link}
            onChange={(event) => setLink(event.target.value)}
            placeholder="Arweave package URL or transaction ID"
            required
          />
        </label>
        <button className="button" disabled={pending || !link.trim()}>
          Load & verify
        </button>
      </form>
      {remotes.length > 0 && (
        <details open>
          <summary>Recent DAO archive candidates (up to 25)</summary>
          <div className="rewards-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Cycle</th>
                  <th>Revision</th>
                  <th>Claimed author</th>
                  <th>Index status</th>
                  <th>Load</th>
                </tr>
              </thead>
              <tbody>
                {remotes.map((remote) => (
                  <tr key={remote.id}>
                    <td>{remote.cycleId}</td>
                    <td>{remote.revision}</td>
                    <td>
                      <code>{remote.author}</code>
                    </td>
                    <td>
                      {remote.height ? `Block ${remote.height}` : "Pending"}
                    </td>
                    <td>
                      <button
                        className="button"
                        disabled={pending}
                        onClick={() => void loadRemote(remote.id)}
                      >
                        Verify version
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      <label>
        Saved or loaded version
        <select
          value={selected}
          disabled={pending}
          onChange={(event) => {
            setSelected(event.target.value);
            setQuote(null);
            setConsent(false);
          }}
        >
          <option value="">Select version</option>
          {entries.map(({ version }) => (
            <option key={version.hash} value={version.hash}>
              v{version.manifest.revision} · {version.manifest.stage} ·{" "}
              {version.manifest.program} · {version.manifest.createdAt} ·{" "}
              {version.hash.slice(0, 10)}
            </option>
          ))}
        </select>
      </label>
      <PrivateRewardArchive
        version={entry?.version}
        initialId={entry?.encryptedArchiveId}
        incoming={encryptedImport}
        onRecovered={(version, id) => {
          remember(version, undefined, id);
          setEncryptedImport(null);
          if (id && cycle.versionLineage?.hash === version.hash)
            onLineage({ ...cycle.versionLineage, arweaveId: id });
          setMessage(
            "Signed version loaded. Compare it with the current draft before restoring; local working copies remain unencrypted in this browser.",
          );
        }}
      />
      {entry && (
        <>
          <p>
            Cycle <code>{entry.version.manifest.cycleId}</code> · signed by{" "}
            <code>{entry.version.manifest.author}</code>
            <br />
            SHA-256: <code>{entry.version.hash}</code>
            <br />
            Parent:{" "}
            <code>
              {entry.version.manifest.parent?.hash ?? "First version"}
            </code>
          </p>
          {entry.version.manifest.calculationVersion !==
            CALCULATION_VERSION && (
            <p className="rewards-issues">
              This archive uses calculation release{" "}
              {entry.version.manifest.calculationVersion}. Its signature and
              file hashes can be checked, but this release cannot reproduce its
              historical calculations. Restoring opens a draft for review under
              the current rules.
            </p>
          )}
          {entry.version.manifest.parent?.arweaveId && (
            <button
              className="button"
              disabled={pending}
              onClick={() =>
                void loadRemote(entry.version.manifest.parent!.arweaveId!)
              }
            >
              Load parent version
            </button>
          )}
          <div className="rewards-actions">
            <button
              className="button"
              onClick={() =>
                download(
                  `grape-${entry.version.manifest.cycleId}-v${entry.version.manifest.revision}.json`,
                  canonical(entry.version),
                  "application/json",
                )
              }
            >
              <Download size={15} />
              Download signed package
            </button>
            <button
              className="button"
              disabled={pending}
              onClick={async () => {
                setPending(true);
                try {
                  const next = await restoreRewardVersion(
                    entry.version,
                    entry.receipt?.archiveId,
                  );
                  download(
                    "grape-before-version-restore.json",
                    JSON.stringify(cycle, null, 2),
                  );
                  onRestore(next);
                  setMessage(
                    "Previous draft backed up. Version restored as an editable draft; review and confirm the policy again.",
                  );
                } catch (error) {
                  setMessage(
                    error instanceof Error
                      ? error.message
                      : "Unable to restore.",
                  );
                } finally {
                  setPending(false);
                }
              }}
            >
              Back up & restore as draft
            </button>
          </div>
          <details>
            <summary>
              Compare saved version → current draft · {changes.length} changes
            </summary>
            <div className="rewards-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Field</th>
                    <th>Saved</th>
                    <th>Current</th>
                  </tr>
                </thead>
                <tbody>
                  {changes.slice(0, 200).map((change) => (
                    <tr key={change.path}>
                      <td>{change.path}</td>
                      <td>
                        <pre>{change.before}</pre>
                      </td>
                      <td>
                        <pre>{change.after}</pre>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {changes.length > 200 && (
              <p>
                First 200 changes shown. Download the package for the full saved
                state.
              </p>
            )}
          </details>
          <details>
            <summary>Saved proposal text</summary>
            <textarea
              readOnly
              rows={12}
              value={entry.version.files["proposal.md"]}
              aria-label="Saved version proposal text"
            />
          </details>
          {entry.version.manifest.stage === "frozen" && (
            <details>
              <summary>Public governance publication — unencrypted</summary>
              <h4>Publish this frozen version to Arweave</h4>
              <p>
                Uploads the signed reward package and a proposal document with
                its version reference. Member names, wallets, work evidence and
                DAO call notes become public and permanent. Import-only
                spreadsheet citations and downloaded guide bodies are excluded.
              </p>
              <button
                className="button"
                disabled={pending || !account || !!entry.receipt?.proposalId}
                onClick={() => void quoteUpload()}
              >
                Estimate permanent upload cost
              </button>
              {quote?.hash === entry.version.hash && (
                <>
                  <p>
                    Estimated upload: {quote.bytes.toLocaleString()} bytes ·{" "}
                    {quote.winc} Winston credits. Credits are charged to the
                    connected upload wallet; no SOL transfer is sent by this
                    tool.{" "}
                    <a
                      href="https://console.ar.io/topup"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Manage Turbo credits
                    </a>
                  </p>
                  <label className="rewards-check">
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(event) => setConsent(event.target.checked)}
                    />
                    I understand this publishes member identities, recipient
                    wallets, amounts and call notes in readable form,
                    permanently, using my Turbo credits.
                  </label>
                  <button
                    className="button primary"
                    disabled={pending || !consent}
                    onClick={() => void publish()}
                  >
                    {pending
                      ? "Publishing…"
                      : entry.receipt
                        ? "Finish permanent publication"
                        : "Publish permanently to Arweave"}
                  </button>
                </>
              )}
            </details>
          )}
          {entry.receipt && (
            <>
              <p>
                {entry.receipt.status === "verified"
                  ? "Archive content and wallet signature verified; confirm settlement separately."
                  : "Upload accepted; retrieval and settlement may still be pending."}
              </p>
              <label>
                Permanent version package
                <input
                  readOnly
                  value={`https://arweave.net/${entry.receipt.archiveId}`}
                  onFocus={(event) => event.currentTarget.select()}
                />
              </label>
              <button
                className="button"
                disabled={pending}
                onClick={() => void loadRemote(entry.receipt!.archiveId)}
              >
                Verify archive retrieval
              </button>
              {entry.receipt.proposalId && (
                <>
                  <label>
                    Proposal description URL for governance.so
                    <input
                      readOnly
                      value={`https://arweave.net/${entry.receipt.proposalId}`}
                      onFocus={(event) => event.currentTarget.select()}
                    />
                  </label>
                  <div className="rewards-actions">
                    <a
                      className="button"
                      href={`https://arweave.net/${entry.receipt.proposalId}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <ExternalLink size={15} />
                      View permanent proposal
                    </a>
                    <button
                      className="button"
                      onClick={() =>
                        void navigator.clipboard
                          .writeText(
                            `https://arweave.net/${entry.receipt!.proposalId}`,
                          )
                          .then(
                            () => setMessage("Permanent proposal URL copied."),
                            () =>
                              setMessage(
                                "Select the proposal URL and copy it manually.",
                              ),
                          )
                      }
                    >
                      <Copy size={15} />
                      Copy permanent proposal link
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </>
      )}
      {message && <p role="status">{message}</p>}
    </details>
  );
}
