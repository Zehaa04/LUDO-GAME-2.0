import express from 'express';
import cors from 'cors';
import { DiceApplicationService } from './application/DiceApplicationService';
import { DiceController } from './adapters/in/web/DiceController';
import { DiceRouter } from './adapters/in/web/DiceRouter';

const app = express();

app.use(cors());
app.use(express.json());

const diceApplicationService = new DiceApplicationService();
const diceController = new DiceController(diceApplicationService);
const diceRouter = new DiceRouter(diceController);

app.use('/api/v1/dice', diceRouter.getRouter());

app.get('/health', (req, res) => {
    res.status(200).json({ status: 'ok', service: 'dice-microservice' });
});

export default app;