import { NextFunction, Request, RequestHandler, Response } from 'express';

export interface DeprecationMiddlewareOptions {
  /** Marca de obsolescencia IETF (RFC 8594 / draft-ietf-httpapi-deprecation-header). */
  deprecation?: string;
  /** Fecha HTTP-date de retiro definitivo conforme a RFC 8594. */
  sunset?: string;
  /** Ruta de la versión sucesora anunciada en la cabecera Link (rel="successor-version"). */
  successorUrl?: string;
}

export const DEFAULT_DEPRECATION_HEADER = '@1761868800';
export const DEFAULT_SUNSET_HEADER = 'Sat, 31 Oct 2026 23:59:59 GMT';

/**
 * Middleware de obsolescencia de APIs (IETF RFC 8594).
 * Inyecta las cabeceras estándar Deprecation y Sunset (y opcionalmente Link successor-version)
 * para notificar a clientes legacy sobre el retiro programado de un endpoint sin romper contratos.
 */
export function deprecateEndpoint(
  options: DeprecationMiddlewareOptions = {},
): RequestHandler {
  const deprecation = options.deprecation ?? DEFAULT_DEPRECATION_HEADER;
  const sunset = options.sunset ?? DEFAULT_SUNSET_HEADER;
  const successorUrl = options.successorUrl;

  return (_req: Request, res: Response, next: NextFunction): void => {
    res.setHeader('Deprecation', deprecation);
    res.setHeader('Sunset', sunset);

    if (successorUrl) {
      res.append('Link', `<${successorUrl}>; rel="successor-version"`);
    }

    next();
  };
}
