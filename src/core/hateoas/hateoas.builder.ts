export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Enlace de hipermedio conforme a JSON HAL / RFC 8288. */
export interface HateoasLink {
  href: string;
  method?: HttpMethod;
  title?: string;
}

export type HateoasLinks = Record<string, HateoasLink>;

export interface PaginationLinksParams {
  basePath: string;
  page: number;
  limit: number;
  totalPages: number;
}

/**
 * Construye los enlaces de navegación paginada (self, first, prev, next, last)
 * para respuestas de colección conforme a Richardson Nivel 3 (HATEOAS).
 */
export function buildPaginationLinks(params: PaginationLinksParams): HateoasLinks {
  const { basePath, page, limit, totalPages } = params;
  const lastPage = Math.max(1, totalPages);

  const links: HateoasLinks = {
    self: {
      href: `${basePath}?page=${page}&limit=${limit}`,
      method: 'GET',
      title: 'Página actual',
    },
    first: {
      href: `${basePath}?page=1&limit=${limit}`,
      method: 'GET',
      title: 'Primera página',
    },
    last: {
      href: `${basePath}?page=${lastPage}&limit=${limit}`,
      method: 'GET',
      title: 'Última página',
    },
  };

  if (page > 1 && page <= lastPage + 1) {
    links['prev'] = {
      href: `${basePath}?page=${Math.min(page - 1, lastPage)}&limit=${limit}`,
      method: 'GET',
      title: 'Página anterior',
    };
  }

  if (page < totalPages) {
    links['next'] = {
      href: `${basePath}?page=${page + 1}&limit=${limit}`,
      method: 'GET',
      title: 'Página siguiente',
    };
  }

  return links;
}

/**
 * Formatea enlaces HATEOAS al formato de cabecera HTTP Link (RFC 8288).
 */
export function formatRfc8288LinkHeader(links: HateoasLinks): string {
  return Object.entries(links)
    .map(([rel, link]) => `<${link.href}>; rel="${rel}"`)
    .join(', ');
}
