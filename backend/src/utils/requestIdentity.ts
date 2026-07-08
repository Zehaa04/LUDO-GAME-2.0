import { Request } from "express";

export type RequestIdentity = {
  id: string;
  name?: string;
  source: "auth" | "guest";
};

const GUEST_ID_PATTERN = /^guest-[a-zA-Z0-9-]{8,80}$/;

export function getRequestIdentity(req: Request): RequestIdentity | null {
  const auth = (req as any).auth;
  if (auth?.sub) {
    return {
      id: String(auth.sub),
      name: String(auth.preferred_username || auth.name || auth.email || "Player"),
      source: "auth",
    };
  }

  const guestId = req.header("x-guest-id");
  if (guestId && GUEST_ID_PATTERN.test(guestId)) {
    return {
      id: guestId,
      source: "guest",
    };
  }

  return null;
}
