export type PersonalGistGuide = {
  id: string;
  url: string;
  title: string;
  filename: string;
  body?: string;
};
export function validateGistGuide(value: unknown): PersonalGistGuide {
  const g = value as PersonalGistGuide;
  if (
    !g ||
    typeof g.id !== "string" ||
    !/^[a-f0-9]{5,40}$/.test(g.id) ||
    typeof g.url !== "string" ||
    !new RegExp(`^https://gist\\.github\\.com/[A-Za-z0-9-]+/${g.id}$`).test(
      g.url,
    ) ||
    typeof g.title !== "string" ||
    !g.title.trim() ||
    g.title.length > 2000 ||
    typeof g.filename !== "string" ||
    !g.filename ||
    g.filename.length > 255 ||
    (g.body !== undefined &&
      (typeof g.body !== "string" || g.body.length > 60000))
  )
    throw Error("Invalid personal Gist guide.");
  return g;
}
