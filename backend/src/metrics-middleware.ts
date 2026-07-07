import { Request, Response, NextFunction } from 'express';
import { httpRequestsTotal, httpRequestDuration } from './metrics';

export const metricsMiddleware = () => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const end = httpRequestDuration.startTimer();
    
    res.on('finish', () => {
      const route = req.route?.path || req.path || 'unknown';
      
      httpRequestsTotal.inc({
        method: req.method,
        route: route,
        status: res.statusCode
      });
      
      end({ method: req.method, route: route });
    });
    
    next();
  };
};
