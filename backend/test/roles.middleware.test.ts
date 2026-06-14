import { requireRole } from "../src/middleware/roles";

const createResponseMock = () => {
  const response = {
    status: jest.fn(),
    json: jest.fn(),
  };

  response.status.mockReturnValue(response);
  return response;
};

describe("requireRole middleware", () => {
  it("calls next when the required role is present", () => {
    const middleware = requireRole("admin");
    const request = {
      auth: {
        realm_access: {
          roles: ["player", "admin"],
        },
      },
    };
    const response = createResponseMock();
    const next = jest.fn();

    middleware(request, response as any, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(response.status).not.toHaveBeenCalled();
    expect(response.json).not.toHaveBeenCalled();
  });

  it("returns 403 when the required role is missing", () => {
    const middleware = requireRole("admin");
    const request = {
      auth: {
        realm_access: {
          roles: ["player"],
        },
      },
    };
    const response = createResponseMock();
    const next = jest.fn();

    middleware(request, response as any, next);

    expect(next).not.toHaveBeenCalled();
    expect(response.status).toHaveBeenCalledWith(403);
    expect(response.json).toHaveBeenCalledWith({ error: "Forbidden" });
  });

  it("returns 403 when req.auth is missing", () => {
    const middleware = requireRole("admin");
    const request = {};
    const response = createResponseMock();
    const next = jest.fn();

    middleware(request, response as any, next);

    expect(next).not.toHaveBeenCalled();
    expect(response.status).toHaveBeenCalledWith(403);
    expect(response.json).toHaveBeenCalledWith({ error: "Forbidden" });
  });

  it("returns 403 when the role list is empty", () => {
    const middleware = requireRole("admin");
    const request = {
      auth: {
        realm_access: {
          roles: [],
        },
      },
    };
    const response = createResponseMock();
    const next = jest.fn();

    middleware(request, response as any, next);

    expect(next).not.toHaveBeenCalled();
    expect(response.status).toHaveBeenCalledWith(403);
    expect(response.json).toHaveBeenCalledWith({ error: "Forbidden" });
  });

  it("grants access when one of multiple roles matches", () => {
    const middleware = requireRole("host");
    const request = {
      auth: {
        realm_access: {
          roles: ["viewer", "host", "player"],
        },
      },
    };
    const response = createResponseMock();
    const next = jest.fn();

    middleware(request, response as any, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(response.status).not.toHaveBeenCalled();
    expect(response.json).not.toHaveBeenCalled();
  });
});
