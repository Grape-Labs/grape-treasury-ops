export async function fetchGatewaySnapshot(gateway: string, id: string) {
  let url = new URL(`${gateway}/${id}`);
  const host = url.hostname;
  const signal = AbortSignal.timeout(10000);
  for (let hop = 0; hop <= 3; hop++) {
    const response = await fetch(url.href, { cache: "no-store", redirect: "manual", signal });
    if (![301, 302, 303, 307, 308].includes(response.status)) return response;
    const location = response.headers.get("location");
    await response.body?.cancel();
    if (!location || hop === 3) throw Error("Invalid archive redirect.");
    const next = new URL(location, url);
    if (next.protocol !== "https:" || next.port || next.username || next.password || next.search || next.hash || next.pathname !== `/${id}` || (next.hostname !== host && !next.hostname.endsWith(`.${host}`))) throw Error("Untrusted archive redirect.");
    url = next;
  }
  throw Error("Too many archive redirects.");
}
