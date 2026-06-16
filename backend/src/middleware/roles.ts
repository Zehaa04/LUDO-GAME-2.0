export const requireRole = (role: string) => {
  return (req: any, res: any, next: any) => {
    const roles = req.auth?.realm_access?.roles || [];

    if (!roles.includes(role)) {
      return res.status(403).json({ error: "Forbidden" });
    }

    next();
  };
};