import { Request, Response } from 'express';
import { register } from './metrics';

export class MetricsController {
  async getMetrics(req: Request, res: Response): Promise<void> {
    try {
      res.set('Content-Type', register.contentType);
      res.send(await register.metrics());
    } catch (err) {
      res.status(500).json({ error: 'Metrics unavailable' });
    }
  }
}
