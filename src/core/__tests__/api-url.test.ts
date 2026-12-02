import { describe, expect, it } from "vitest";
import { DosyaTvApi } from "../api";
import { HttpClient } from "../http";

const api = new DosyaTvApi(new HttpClient({ baseUrl: "https://api.dosya.dev/" }), "dosya-tvos");

describe("apiUrl: the bearer token never leaves dosya's API origin", () => {
  it("resolves a relative path against the API", () => {
    expect(api.apiUrl("/api/files/f1/thumb?w=512&version=2")).toBe("https://api.dosya.dev/api/files/f1/thumb?w=512&version=2");
    expect(api.apiUrl("api/x")).toBe("https://api.dosya.dev/api/x");
  });

  it("keeps an absolute URL on the API's own origin", () => {
    expect(api.apiUrl("https://api.dosya.dev/api/files/f1/thumb")).toBe("https://api.dosya.dev/api/files/f1/thumb");
    expect(api.apiUrl("HTTPS://API.DOSYA.DEV/api/x")).toBe("HTTPS://API.DOSYA.DEV/api/x");
  });

  it.each([
    "https://evil.example/steal.png",
    "http://api.dosya.dev/api/x",               // downgraded scheme
    "https://api.dosya.dev.evil.example/x",     // look-alike host
    "https://api.dosya.dev@evil.example/x",     // userinfo trick
    "https://api.dosya.dev:8443/x",             // other port
    "//evil.example/x",                         // protocol-relative
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "file:///etc/passwd",
  ])("refuses %s", (u) => {
    expect(api.apiUrl(u)).toBeNull();
  });
});
