import express from 'express';
import cors from 'cors';
// Grafana: Prometheus-Metriken für Monitoring
import client from 'prom-client';
import { DiceApplicationService } from './application/DiceApplicationService';
import { DiceController } from './adapters/in/web/DiceController';
import { DiceRouter } from './adapters/in/web/DiceRouter';

// Erstellen von Prometheusregistry
const register = new client.Registry();
client.collectDefaultMetrics({ register });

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

// Grafana: Metriken-Endpoint für Prometheus
app.get('/metrics', async (_req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

export default app;