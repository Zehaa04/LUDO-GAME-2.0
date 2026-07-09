import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearGuestIdentity,
  getGuestId,
  getGuestRequestHeaders,
  getOrCreateGuestIdentity,
  isGuestSession,
} from "./guestIdentity";

describe("FE-045 stable guest identity", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("creates one stable identity and keeps unrelated session data when cleared", () => {
    vi.stubGlobal("crypto", { randomUUID: vi.fn(() => "abc-def-12345678") });
    const first = getOrCreateGuestIdentity();
    const second = getOrCreateGuestIdentity();
    localStorage.setItem("ludo-user-preference", "sound-on");

    expect(first).toEqual({ id: "guest-abc-def-12345678", name: "Guest-ABCDEF12" });
    expect(second).toEqual(first);
    expect(isGuestSession()).toBe(true);
    expect(getGuestRequestHeaders()).toEqual({ "X-Guest-Id": first.id });
    expect(getGuestRequestHeaders(false)).toEqual({});

    clearGuestIdentity();
    expect(getGuestId()).toBeNull();
    expect(isGuestSession()).toBe(false);
    expect(localStorage.getItem("ludo-user")).toBe(first.name);
    expect(localStorage.getItem("ludo-user-preference")).toBe("sound-on");
  });

  it("uses its fallback generator when randomUUID is unavailable", () => {
    vi.stubGlobal("crypto", undefined);
    vi.spyOn(Date, "now").mockReturnValue(123456789);
    vi.spyOn(Math, "random").mockReturnValue(0.123456789);

    const identity = getOrCreateGuestIdentity();

    expect(identity.id).toMatch(/^guest-21i3v9-4fzzzxjy$/);
    expect(identity.name).toMatch(/^Guest-[A-Z0-9]{8}$/);
  });
});
