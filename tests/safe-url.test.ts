import { describe, expect, it } from "vitest";
import { isPublicIp, parsePublicUrl } from "../lib/safe-url";

describe("parsePublicUrl", () => {
  it.each([
    ["example.com", "https://example.com/"],
    [" http://example.com/a?b=1#c ", "http://example.com/a?b=1"],
    ["https://example.com:443/", "https://example.com/"],
  ])("accepts %s", (input, expected) => expect(parsePublicUrl(input).toString()).toBe(expected));

  it.each([
    "", "localhost", "http://localhost:3000", "http://127.0.0.1", "http://2130706433", "http://0x7f.1",
    "http://10.0.0.1", "http://192.168.1.1", "http://169.254.169.254/latest/meta-data", "http://[::1]/",
    "http://[::ffff:127.0.0.1]/", "http://[fd00::1]/", "http://printer.local", "http://db.internal", "http://db.internal.",
    "https://user:pass@example.com", "https://example.com:8080", "ftp://example.com", "file:///etc/passwd",
    "javascript:alert(1)",
  ])("rejects %s", (input) => expect(() => parsePublicUrl(input)).toThrow());
});

it("recognizes public addresses", () => {
  expect(isPublicIp("93.184.216.34")).toBe(true);
  expect(isPublicIp("2606:2800:220:1::1")).toBe(true);
  for (const ip of ["0.0.0.0", "100.64.0.1", "172.16.0.1", "fe80::1", "64:ff9b::a00:1", "nonsense"]) {
    expect(isPublicIp(ip), ip).toBe(false);
  }
});
