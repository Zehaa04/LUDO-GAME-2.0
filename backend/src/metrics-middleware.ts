import { Request, Response, NextFunction } from 'express';
import { httpRequestsTotal, httpRequestDuration } from './metrics';

export const metricsMiddleware = () => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const startedAt = process.hrtime.bigint();
    
    res.on('finish', () => {
      const route = req.route?.path || req.path || 'unknown';
      
      httpRequestsTotal.inc({
        method: req.method,
        route: route,
        status: res.statusCode
      });
      
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      httpRequestDuration.observe({ method: req.method, route: route }, durationMs);
    });
    
    next();
  };
};
