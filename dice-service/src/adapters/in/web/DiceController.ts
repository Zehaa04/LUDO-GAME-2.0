import { Request, Response } from 'express';
import { RollDiceUseCase } from '../../../application/ports/in/RollDiceUseCase';

export class DiceController {
    constructor(private readonly rollDiceUseCase: RollDiceUseCase) {}

    public handleRoll = (req: Request, res: Response): void => {
        try {
            const rolledValue = this.rollDiceUseCase.execute();
            res.status(200).json({ value: rolledValue });
        } catch (error) {
            res.status(500).json({ error: 'Failed to process dice roll operation.' });
        }
    };
}