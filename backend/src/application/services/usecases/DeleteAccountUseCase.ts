import { IIdentityAdmin } from "../../../ports/IIdentityAdmin";
import { IPlayerDeletionRepository } from "../../../ports/IPlayerDeletionRepository";

export class DeleteAccountUseCase {
  constructor(
    private readonly playerRepository: IPlayerDeletionRepository,
    private readonly identityAdmin: IIdentityAdmin,
  ) {}

  async execute(userId: string): Promise<void> {
    await this.playerRepository.deleteById(userId);
    await this.identityAdmin.deleteUser(userId);
  }
}
