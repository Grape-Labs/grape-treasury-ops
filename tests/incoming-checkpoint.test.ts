import { test } from "node:test";
import assert from "node:assert/strict";
import { captureIncomingCheckpoint, clearIncomingCheckpoint } from "../lib/incoming-checkpoint";

test("handoff links survive wallet-gate capture in memory and are consumed only after opening", () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
  const hash = `#checkpoint=${"a".repeat(43)}&key=grape-recovery-v1.${"B".repeat(43)}&hash=${"c".repeat(64)}`;
  const location = { href: `https://treasury.example/${hash}`, hash, pathname: "/", search: "" };
  const replacements: string[] = [];
  Object.defineProperty(globalThis, "window", { configurable: true, value: {
    location,
    history: { replaceState: (_state: unknown, _title: string, url: string) => { replacements.push(url); location.hash = ""; } },
  } });
  try {
    const link = captureIncomingCheckpoint();
    assert.equal(link, location.href);
    assert.deepEqual(replacements, ["/"]);
    assert.equal(captureIncomingCheckpoint(), link);
    clearIncomingCheckpoint("another link");
    assert.equal(captureIncomingCheckpoint(), link);
    clearIncomingCheckpoint(link);
    assert.equal(captureIncomingCheckpoint(), "");
  } finally {
    clearIncomingCheckpoint(location.href);
    if (descriptor) Object.defineProperty(globalThis, "window", descriptor);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("old Vercel checkpoint links carry their full fragment to the production sign-in origin", () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
  const fragment = `#checkpoint=${"a".repeat(43)}&key=grape-recovery-v1.${"B".repeat(43)}&hash=${"c".repeat(64)}`;
  const destinations: string[] = [];
  const location = { origin: "https://grape-treasury-ops.vercel.app", hash: fragment, replace: (url: string) => destinations.push(url) };
  Object.defineProperty(globalThis, "window", { configurable: true, value: { location } });
  try {
    assert.equal(captureIncomingCheckpoint(), "");
    assert.deepEqual(destinations, ["https://treasuryops.governance.so/" + fragment]);
    location.hash = "";
    captureIncomingCheckpoint();
    assert.equal(destinations.length, 1);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "window", descriptor);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
