export interface PlayerIdentity {
  id: string;
  nickname: string;
}

export interface IPlayerRepository {
  findOrCreateByNickname(nickname: string, tx?: any): Promise<PlayerIdentity>;
  findOrCreateByIdentity(id: string, nickname: string, tx?: any): Promise<PlayerIdentity>;
  findById(id: string, tx?: any): Promise<PlayerIdentity | null>;
}
