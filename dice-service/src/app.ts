import express from 'express';
import cors from 'cors';
import client from 'prom-client';
import { DiceApplicationService } from './application/DiceApplicationService';
import { DiceController } from './adapters/in/web/DiceController';
import { DiceRouter } from './adapters/in/web/DiceRouter';

const register = new client.Registry();
client.collectDefaultMetrics({ register });

// HTTP Request Duration
const httpRequestDuration = new client.Histogram({
  name: 'dice_http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5]
});
register.registerMetric(httpRequestDuration);

// Request Count
const httpRequestCount = new client.Counter({
  name: 'dice_http_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'route', 'status_code']
});
register.registerMetric(httpRequestCount);

// Error Count
const httpErrorCount = new client.Counter({
  name: 'dice_http_errors_total',
  help: 'Total number of HTTP errors (4xx + 5xx)',
  labelNames: ['method', 'route', 'status_code']
});
register.registerMetric(httpErrorCount);

// Dice Roll Counter (by value 1-6)
const diceRollCounter = new client.Counter({
  name: 'dice_rolls_total',
  help: 'Total number of dice rolls',
  labelNames: ['value']
});
register.registerMetric(diceRollCounter);

// Dice Roll Duration
const diceRollDuration = new client.Histogram({
  name: 'dice_roll_duration_seconds',
  help: 'Duration of dice roll operations',
  buckets: [0.001, 0.002, 0.005, 0.01, 0.025]
});
register.registerMetric(diceRollDuration);

const app = express();

app.use(cors());
app.use(express.json());

// Metrics Middleware
app.use((req, res, next) => {
  const end = httpRequestDuration.startTimer();
  res.on('finish', () => {
    const statusCode = res.statusCode;
    const labels = {
      method: req.method,
      route: req.route?.path || req.path,
      status_code: statusCode
    };

    httpRequestDuration.observe(labels, end());
    httpRequestCount.inc(labels);

    if (statusCode >= 400) {
      httpErrorCount.inc(labels);
    }
  });
  next();
});

// Metrics Endpoint
app.get('/metrics', async (_req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

const diceApplicationService = new DiceApplicationService();
const diceController = new DiceController(diceApplicationService);
const diceRouter = new DiceRouter(diceController);

// Wrap dice roll with metrics
const originalHandle = diceController.handleRoll;
diceController.handleRoll = (req, res) => {
  const end = diceRollDuration.startTimer();
  try {
    const result = diceApplicationService.execute();
    diceRollCounter.inc({ value: result.toString() });
    res.status(200).json({ value: result });
  } catch (error) {
    res.status(500).json({ error: 'Failed to process dice roll operation.' });
  } finally {
    end();
  }
};

app.use('/api/v1/dice', diceRouter.getRouter());

app.get('/health', (req, res) => {
    res.status(200).json({ status: 'ok', service: 'dice-microservice' });
});

export default app;