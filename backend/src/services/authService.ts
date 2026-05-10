export const extractUser = (req: any) => {
  const user = req.auth;

  return {
    id: user?.sub,
    username: user?.preferred_username,
    roles: user?.realm_access?.roles || [],
  };
};