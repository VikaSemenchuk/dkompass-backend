// CLIENT_URL is also used as the CORS list, so it may hold several addresses
// separated by commas, for example "http://localhost:5173,https://site.netlify.app".
// A link in an email needs exactly one address. We take the first one that is
// not localhost (the real site), or the first one if all of them are local
// (development). Spaces and a slash at the end are removed.
export function getClientUrl(): string {
  const urls = (process.env.CLIENT_URL ?? "")
    .split(",")
    .map((url) => url.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  const url =
    urls.find((candidate) => !/^https?:\/\/(localhost|127\.0\.0\.1)\b/.test(candidate)) ??
    urls[0];

  if (!url) {
    throw new Error("CLIENT_URL is not set");
  }

  return url;
}
