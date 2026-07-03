import { extractUser } from "../src/application/services/authService";

describe("extractUser", () => {
  it("maps id, username, and roles from a complete auth object", () => {
    const request = {
      auth: {
        sub: "user-123",
        preferred_username: "alice",
        realm_access: {
          roles: ["player", "admin"],
        },
      },
    };

    expect(extractUser(request)).toEqual({
      id: "user-123",
      username: "alice",
      roles: ["player", "admin"],
    });
  });

  it("returns undefined identity fields and empty roles when req.auth is missing", () => {
    expect(extractUser({})).toEqual({
      id: undefined,
      username: undefined,
      roles: [],
    });
  });

  it("returns empty roles when realm_access is missing", () => {
    const request = {
      auth: {
        sub: "user-456",
        preferred_username: "bob",
      },
    };

    expect(extractUser(request)).toEqual({
      id: "user-456",
      username: "bob",
      roles: [],
    });
  });

  it("preserves id and roles when preferred_username is missing", () => {
    const request = {
      auth: {
        sub: "user-789",
        realm_access: {
          roles: ["host"],
        },
      },
    };

    expect(extractUser(request)).toEqual({
      id: "user-789",
      username: undefined,
      roles: ["host"],
    });
  });
});
