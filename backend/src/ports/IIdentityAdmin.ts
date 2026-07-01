export interface IIdentityAdmin {
  deleteUser(userId: string): Promise<void>;
}
