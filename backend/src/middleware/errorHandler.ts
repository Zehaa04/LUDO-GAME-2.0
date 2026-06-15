import { ErrorRequestHandler } from "express";

interface HttpError extends Error {
  status?: number;
  statusCode?: number;
}

const getStatusCode = (error: HttpError): number => {
  const status = error.status ?? error.statusCode;
  return status && status >= 400 && status < 600 ? status : 500;
};

export const createErrorHandler = (isProduction: boolean): ErrorRequestHandler => {
  return (error: HttpError, _req, res, _next) => {
    const status = getStatusCode(error);

    if (status >= 500) {
      console.error(error);
    }

    const message = status >= 500 && isProduction
      ? "Internal server error"
      : error.message || "Internal server error";

    res.status(status).json({ error: message });
  };
};
