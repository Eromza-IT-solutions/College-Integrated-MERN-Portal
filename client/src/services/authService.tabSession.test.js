// Each browser tab keeps its own session id, so a login in one tab does not replace another tab's
// account. These tests use a fake http client, so no server is needed.
import { beforeEach, describe, expect, it, vi } from "vitest";
import http from "./http";
import * as authService from "./authService";
import { readTabSessionToken, writeTabSessionToken } from "./tabSession";

vi.mock("./http", () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const loginPayload = (role, sessionToken) => ({
  data: {
    data: {
      user: { id: `${role}-1`, fullName: `${role} Person`, role, status: "active" },
      permissions: [],
      ...(sessionToken ? { sessionToken } : {}),
    },
  },
});

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
});

describe("signing in per tab", () => {
  it("remembers the tab's own session id returned by the server", async () => {
    http.post.mockResolvedValue(loginPayload("websiteAdmin", "session-of-this-tab"));

    const session = await authService.login({ identifier: "a@demo.example", password: "Passw0rd!" });

    expect(readTabSessionToken()).toBe("session-of-this-tab");
    expect(session.user.name).toBe("websiteAdmin Person");
    expect(session.user.role).toBe("websiteAdmin");
  });

  it("leaves other tabs' tokens alone (they live in their own sessionStorage)", async () => {
    writeTabSessionToken("session-of-another-tab");
    http.post.mockResolvedValue(loginPayload("admissionAdmin", "session-of-this-tab"));

    await authService.login({ identifier: "b@demo.example", password: "Passw0rd!" });

    expect(readTabSessionToken()).toBe("session-of-this-tab");
  });

  it("does not invent a token for cookie-only (non-browser) clients", async () => {
    http.post.mockResolvedValue(loginPayload("student"));

    await authService.login({ identifier: "c@demo.example", password: "Passw0rd!" });

    expect(readTabSessionToken()).toBe(null);
  });

  it("signs out this tab only", async () => {
    writeTabSessionToken("session-of-this-tab");
    http.post.mockResolvedValue({ data: { data: { loggedOut: true } } });

    await authService.logout();

    expect(readTabSessionToken()).toBe(null);
  });

  it("forgets a session the server no longer knows", async () => {
    writeTabSessionToken("expired-session");
    http.get.mockRejectedValue(new Error("Unauthorized", { cause: { response: { status: 401 } } }));

    expect(await authService.fetchCurrentSession()).toBe(null);
    expect(readTabSessionToken()).toBe(null);
  });

  it("keeps the token when /auth/me fails for another reason (network blip)", async () => {
    writeTabSessionToken("still-good");
    http.get.mockRejectedValue(new Error("Network Error"));

    await expect(authService.fetchCurrentSession()).rejects.toThrow("Network Error");
    expect(readTabSessionToken()).toBe("still-good");
  });
});
