// Memory only: never persist bearer keys or pass them to a server.
let incoming = "";
export function captureIncomingCheckpoint() {
  if (typeof window !== "undefined" && window.location.hash.startsWith("#checkpoint=")) {
    incoming = window.location.href;
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }
  return incoming;
}
export function clearIncomingCheckpoint(link: string) {
  if (incoming === link) incoming = "";
}
