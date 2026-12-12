import { beforeEach, describe, expect, it } from "vitest";
import { clearTabSessionToken, readTabSessionToken, writeTabSessionToken } from "./tabSession";

describe("per-tab sign-in storage", () => {
  beforeEach(() => window.sessionStorage.clear());

  it("starts signed out", () => {
    expect(readTabSessionToken()).toBe(null);
  });

  it("keeps this tab's session id", () => {
    writeTabSessionToken("abc123");
    expect(readTabSessionToken()).toBe("abc123");
  });

  it("forgets the session when the tab signs out", () => {
    writeTabSessionToken("abc123");
    clearTabSessionToken();
    expect(readTabSessionToken()).toBe(null);
  });

  it("uses sessionStorage, which the browser keeps per tab", () => {
    writeTabSessionToken("abc123");
    // localStorage is shared by every tab, so it must never hold the session id.
    expect(Object.keys(window.localStorage)).toEqual([]);
    expect(window.sessionStorage.length).toBe(1);
  });
});
