import { Router } from 'express';
import { DiceController } from './DiceController';

export class DiceRouter {
    private readonly router: Router;

    constructor(private readonly diceController: DiceController) {
        this.router = Router();
        this.setupRoutes();
    }

    private setupRoutes(): void {
        this.router.get('/roll', this.diceController.handleRoll);
    }

    public getRouter(): Router {
        return this.router;
    }
}