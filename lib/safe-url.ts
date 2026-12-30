import ipaddr from "ipaddr.js";

export class UnsafeUrlError extends Error {}

const BLOCKED_SUFFIXES = [
  ".localhost", ".local", ".internal", ".intranet", ".lan", ".home",
  ".corp", ".test", ".invalid", ".home.arpa",
];

/** True only for addresses that are routable on the public internet. */
export function isPublicIp(address: string): boolean {
  if (!ipaddr.isValid(address)) return false;
  // process() unwraps IPv4-mapped IPv6, so ::ffff:127.0.0.1 is seen as 127.0.0.1
  return ipaddr.process(address).range() === "unicast";
}

/**
 * Turns user input into a URL we are willing to request, or throws.
 * This checks the text of the URL only. The Worker also resolves the hostname
 * and checks every address, before the first request and after each redirect.
 */
export function parsePublicUrl(input: string): URL {
  const text = input.trim();
  if (!text) throw new UnsafeUrlError("Enter a website address.");
  if (text.length > 2048) throw new UnsafeUrlError("That address is too long.");

  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text);
  let url: URL;
  try {
    url = new URL(hasScheme ? text : `https://${text}`);
  } catch {
    throw new UnsafeUrlError("That doesn't look like a website address. Try example.com.");
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new UnsafeUrlError("Only http and https addresses can be checked.");
  }
  if (url.username || url.password) {
    throw new UnsafeUrlError("Remove the username and password from the address.");
  }
  // The URL parser drops default ports, so anything left is non-standard.
  if (url.port) throw new UnsafeUrlError("Only standard web ports can be checked.");

  const host = url.hostname.replace(/\.$/, "").toLowerCase();
  const literal = host.replace(/^\[|\]$/g, "");
  const isIp = ipaddr.isValid(literal);
  const blockedName =
    !isIp && (!host.includes(".") || BLOCKED_SUFFIXES.some((s) => host.endsWith(s)));
  if (blockedName || (isIp && !isPublicIp(literal))) {
    throw new UnsafeUrlError("That address isn't on the public internet, so it can't be checked.");
  }

  url.hash = "";
  return url;
}
