export interface IPlayerDeletionRepository {
  deleteById(id: string): Promise<void>;
}
