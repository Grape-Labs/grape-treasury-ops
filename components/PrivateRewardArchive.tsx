"use client";
import { useEffect, useRef, useState } from "react";
import { Download, LockKeyhole } from "lucide-react";
import { useWallet } from "./WalletProvider";
import { canonical, sha256, type RewardVersion } from "@/lib/reward-versions";
import {
  encryptRewardVersion,
  decryptRewardVersion,
  validateEncryptedRewardVersion,
  MAX_ENCRYPTED_VERSION_BYTES,
  type EncryptedRewardVersion,
} from "@/lib/reward-encryption";
import {
  encryptedArchiveQuote,
  publishEncryptedArchive,
} from "@/lib/reward-archive-upload";
import { download } from "@/lib/treasury";
export type EncryptedImport = { envelope: EncryptedRewardVersion; id?: string };
export default function PrivateRewardArchive({
  version,
  initialId,
  incoming,
  onRecovered,
}: {
  version?: RewardVersion;
  initialId?: string;
  incoming?: EncryptedImport | null;
  onRecovered: (version: RewardVersion, id?: string) => void;
}) {
  const { account, signMessage } = useWallet();
  const [prepared, setPrepared] = useState<{
    hash: string;
    envelope: EncryptedRewardVersion;
    recoveryKey: string;
    cipherHash: string;
  } | null>(null);
  const [id, setId] = useState(initialId ?? ""),
    [keySaved, setKeySaved] = useState(false),
    [consent, setConsent] = useState(false);
  const [quote, setQuote] = useState<{ bytes: number; winc: string } | null>(
      null,
    ),
    [pending, setPending] = useState(false),
    [message, setMessage] = useState("");
  const [locked, setLocked] = useState<EncryptedImport | null>(null),
    [recovery, setRecovery] = useState("");
  const [remote, setRemote] = useState("");
  const [expectedCipherHash, setExpectedCipherHash] = useState("");
  const uploadFile = useRef<HTMLInputElement>(null),
    keyFile = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setPrepared(null);
    setQuote(null);
    setKeySaved(false);
    setConsent(false);
    setId(initialId ?? "");
  }, [version?.hash]);
  useEffect(() => {
    setId(initialId ?? "");
  }, [initialId]);
  useEffect(() => {
    if (incoming) {
      setLocked(incoming);
      setRecovery("");
      setExpectedCipherHash("");
      setMessage(
        "Encrypted package loaded. Import its recovery key to decrypt in this browser.",
      );
    }
  }, [incoming]);
  useEffect(() => {
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    if (prepared) window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [prepared]);
  async function prepare() {
    if (!version) return;
    setPending(true);
    setMessage("");
    try {
      const encrypted = await encryptRewardVersion(version);
      setPrepared({
        hash: version.hash,
        ...encrypted,
        cipherHash: await sha256(canonical(encrypted.envelope)),
      });
      setQuote(null);
      setKeySaved(false);
      setConsent(false);
      setId("");
      setMessage(
        "Encryption completed locally. Download the encrypted package and separate recovery key before uploading.",
      );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Unable to encrypt version.",
      );
    } finally {
      setPending(false);
    }
  }
  async function estimate() {
    if (!prepared || !account) return;
    setPending(true);
    try {
      setQuote(
        await encryptedArchiveQuote(
          prepared.envelope,
          account.address,
          signMessage,
        ),
      );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Unable to estimate upload.",
      );
    } finally {
      setPending(false);
    }
  }
  async function publish() {
    if (
      !prepared ||
      !version ||
      prepared.hash !== version.hash ||
      !account ||
      !keySaved ||
      !consent ||
      !quote
    )
      return;
    setPending(true);
    setMessage("");
    try {
      const archiveId = await publishEncryptedArchive(
        prepared.envelope,
        account.address,
        signMessage,
      );
      setId(archiveId);
      onRecovered(version, archiveId);
      setConsent(false);
      setQuote(null);
      setMessage(
        "Encrypted upload accepted. Save its package URL and recovery key separately. Retrieval and Arweave settlement may still be pending.",
      );
    } catch (error) {
      setMessage(
        `${error instanceof Error ? error.message : "Upload failed."} If no ID was returned, the request may still have reached the service. Keep your encrypted file and recovery key; check before retrying. Turbo credits may be needed at console.ar.io/topup.`,
      );
    } finally {
      setPending(false);
    }
  }
  async function load() {
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/rewards/versions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: remote }),
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error);
      if (!data.envelope)
        throw Error(
          "This is a public version package. Use Load & verify above to open it.",
        );
      setLocked({
        envelope: validateEncryptedRewardVersion(data.envelope),
        id: data.id,
      });
      setMessage(
        "Ciphertext retrieved. Add its separate recovery key below; decryption happens only in this browser.",
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to load encrypted package.",
      );
    } finally {
      setPending(false);
    }
  }
  async function decrypt() {
    if (!locked) return;
    setPending(true);
    setMessage("");
    try {
      if (
        expectedCipherHash &&
        (await sha256(canonical(locked.envelope))) !== expectedCipherHash
      )
        throw Error(
          "This recovery file belongs to a different encrypted package.",
        );
      const restored = await decryptRewardVersion(locked.envelope, recovery);
      onRecovered(restored, locked.id);
      setRecovery("");
      setExpectedCipherHash("");
      setLocked(null);
      setPrepared(null);
      setQuote(null);
      setKeySaved(false);
      setConsent(false);
      setId(locked.id ?? "");
      setMessage(
        "Decrypted locally. File hashes and author signature verified. The version is loaded for comparison; restore it as a new draft when ready.",
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Decryption failed.");
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="rewards-guide-source">
      <h3>
        <LockKeyhole size={18} /> Encrypted backup & recovery
      </h3>
      <p>
        Encrypt the complete signed snapshot in your browser. The uploaded file
        hides Discord/member identities, their recipient-wallet mappings,
        amounts, proposal text and call notes. It does not publish a readable
        proposal document.
      </p>
      <small>
        Uploader wallet, upload time, file size and application tags remain
        visible. Working drafts and decrypted versions stay readable in this
        browser. Earlier public uploads cannot be made private retroactively.
      </small>
      {version ? (
        <>
          <button
            className="button"
            disabled={pending || !!prepared}
            onClick={() => void prepare()}
          >
            Encrypt selected version
          </button>
          {prepared && (
            <>
              <p>
                Keep the recovery key separate from the uploaded file. Anyone
                holding both can read it. There is no key reset or account-based
                recovery.
              </p>
              <div className="rewards-actions">
                <button
                  className="button"
                  onClick={() =>
                    download(
                      "grape-encrypted-version.json",
                      canonical(prepared.envelope),
                      "application/json",
                    )
                  }
                >
                  <Download size={15} />
                  Download encrypted package
                </button>
                <button
                  className="button primary"
                  onClick={() =>
                    download(
                      "grape-reward-recovery-key.json",
                      JSON.stringify(
                        {
                          format: "grape-reward-recovery-key",
                          schema: 1,
                          recoveryKey: prepared.recoveryKey,
                          encryptedSha256: prepared.cipherHash,
                          ...(id
                            ? { archiveUrl: `https://arweave.net/${id}` }
                            : {}),
                        },
                        null,
                        2,
                      ),
                      "application/json",
                    )
                  }
                >
                  <Download size={15} />
                  Download separate recovery key
                </button>
              </div>
              <label className="rewards-check">
                <input
                  type="checkbox"
                  checked={keySaved}
                  onChange={(event) => setKeySaved(event.target.checked)}
                />
                I saved the recovery key separately and can recover it after
                closing this browser.
              </label>
              <button
                className="button"
                disabled={pending || !account || !keySaved || !!id}
                onClick={() => void estimate()}
              >
                Estimate encrypted upload cost
              </button>
              {quote && (
                <>
                  <p>
                    Estimated upload: {quote.bytes.toLocaleString()} bytes ·{" "}
                    {quote.winc} Winston credits. Only ciphertext will be
                    uploaded.{" "}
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
                    Store the encrypted file permanently using my Turbo credits.
                  </label>
                  <button
                    className="button primary"
                    disabled={pending || !keySaved || !consent}
                    onClick={() => void publish()}
                  >
                    {pending
                      ? "Uploading…"
                      : "Upload encrypted archive to Arweave"}
                  </button>
                </>
              )}
            </>
          )}
          {id && (
            <label>
              Encrypted package URL — requires recovery key
              <input
                readOnly
                value={`https://arweave.net/${id}`}
                onFocus={(event) => event.currentTarget.select()}
              />
            </label>
          )}
        </>
      ) : (
        <p>
          Select a saved version below to create an encrypted backup, or recover
          an existing one here.
        </p>
      )}
      <h4>Recover an encrypted version</h4>
      <div className="rewards-actions">
        <button
          className="button"
          disabled={pending}
          onClick={() => uploadFile.current?.click()}
        >
          Import encrypted package
        </button>
        <button
          className="button"
          disabled={pending}
          onClick={() => keyFile.current?.click()}
        >
          Import recovery key file
        </button>
      </div>
      <input
        type="file"
        hidden
        ref={uploadFile}
        accept=".json,application/json"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          try {
            if (file.size > MAX_ENCRYPTED_VERSION_BYTES)
              throw Error("Encrypted package is too large.");
            setLocked({
              envelope: validateEncryptedRewardVersion(
                JSON.parse(await file.text()),
              ),
            });
            setMessage(
              "Encrypted file loaded. Add its separate recovery key to decrypt locally.",
            );
          } catch (error) {
            setMessage(
              error instanceof Error
                ? error.message
                : "Unable to load encrypted file.",
            );
          } finally {
            event.target.value = "";
          }
        }}
      />
      <input
        type="file"
        hidden
        ref={keyFile}
        accept=".json,application/json"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          try {
            if (file.size > 4096)
              throw Error("Recovery key file is too large.");
            const value = JSON.parse(await file.text());
            if (
              value.format !== "grape-reward-recovery-key" ||
              value.schema !== 1 ||
              typeof value.recoveryKey !== "string" ||
              !/^grape-recovery-v1\.[A-Za-z0-9_-]{43}$/.test(
                value.recoveryKey,
              ) ||
              typeof value.encryptedSha256 !== "string" ||
              !/^[a-f0-9]{64}$/.test(value.encryptedSha256)
            )
              throw Error("Invalid recovery key file.");
            setRecovery(value.recoveryKey);
            setExpectedCipherHash(value.encryptedSha256);
            if (
              typeof value.archiveUrl === "string" &&
              /^https:\/\/arweave\.net\/[\w-]{43}$/.test(value.archiveUrl)
            )
              setRemote(value.archiveUrl);
            setMessage("Recovery key loaded into this browser only.");
          } catch (error) {
            setMessage(
              error instanceof Error
                ? error.message
                : "Unable to load recovery key.",
            );
          } finally {
            event.target.value = "";
          }
        }}
      />
      <form
        className="rewards-proposal-link-form"
        onSubmit={(event) => {
          event.preventDefault();
          void load();
        }}
      >
        <label>
          Encrypted Arweave package URL or ID
          <input
            required
            value={remote}
            onChange={(event) => setRemote(event.target.value)}
            placeholder="https://arweave.net/…"
          />
        </label>
        <button className="button" disabled={pending || !remote.trim()}>
          Load encrypted package
        </button>
      </form>
      <label>
        Recovery key
        <input
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={recovery}
          onChange={(event) => {
            setRecovery(event.target.value);
            setExpectedCipherHash("");
          }}
          placeholder="grape-recovery-v1.…"
        />
      </label>
      <button
        className="button primary"
        disabled={pending || !locked || !recovery.trim()}
        onClick={() => void decrypt()}
      >
        Decrypt & verify locally
      </button>
      <button
        className="button"
        disabled={pending}
        onClick={() => {
          setRecovery("");
          setExpectedCipherHash("");
          setLocked(null);
          setPrepared(null);
          setQuote(null);
          setKeySaved(false);
          setConsent(false);
          setMessage(
            "Recovery keys cleared from this view. Downloaded files are unchanged.",
          );
        }}
      >
        Clear recovery keys from this view
      </button>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
