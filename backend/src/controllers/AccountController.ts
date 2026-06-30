import { Request, Response } from "express";
import { DeleteAccountUseCase } from "../application/services/usecases/DeleteAccountUseCase";
import { clearAuthCookies } from "../middleware/authCookies";

export class AccountController {
  constructor(
    private readonly deleteAccountUseCase: DeleteAccountUseCase,
    private readonly secureCookies: boolean,
  ) {}

  async deleteAccount(req: Request, res: Response): Promise<void> {
    const userId = (req as any).auth?.sub as string | undefined;
    if (!userId) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }

    try {
      await this.deleteAccountUseCase.execute(userId);
      clearAuthCookies(res, this.secureCookies);
      res.status(204).send();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Account deletion failed";
      const status = message.includes("not configured") ? 503 : 502;
      res.status(status).json({ error: message });
    }
  }
}
