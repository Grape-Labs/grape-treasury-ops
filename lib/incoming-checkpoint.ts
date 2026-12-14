// Memory only: never persist bearer keys or pass them to a server.
let incoming = "";
export function captureIncomingCheckpoint() {
  if (typeof window !== "undefined" && window.location.hash.startsWith("#checkpoint=")) {
    if (window.location.origin === "https://grape-treasury-ops.vercel.app") {
      // Continue on the wallet sign-in origin. The recovery key stays in the fragment.
      window.location.replace("https://treasuryops.governance.so/" + window.location.hash);
      return "";
    }
    incoming = window.location.href;
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }
  return incoming;
}
export function clearIncomingCheckpoint(link: string) {
  if (incoming === link) incoming = "";
}
