// The API client tells the server which tab a request comes from, so each tab can have its own user.
import { beforeEach, describe, expect, it, vi } from "vitest";
import http from "./http";
import { writeTabSessionToken } from "./tabSession";

// A stand-in for the network layer: records what axios would have sent.
const send = async () => {
  const adapter = vi.fn(async (config) => ({ data: {}, status: 200, statusText: "OK", headers: {}, config }));
  await http.get("/auth/me", { adapter });
  return adapter.mock.calls[0][0];
};

beforeEach(() => window.sessionStorage.clear());

describe("API client and browser tabs", () => {
  it("marks every request as belonging to a tab", async () => {
    const request = await send();
    expect(request.headers["X-Session-Mode"]).toBe("tab");
  });

  it("sends this tab's session id when it has one", async () => {
    writeTabSessionToken("this-tabs-session");
    const request = await send();
    expect(request.headers["X-Session-Token"]).toBe("this-tabs-session");
  });

  it("sends no session id in a tab that is signed out", async () => {
    const request = await send();
    expect(request.headers["X-Session-Token"]).toBeUndefined();
  });
});
