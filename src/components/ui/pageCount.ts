/** Registros por página na API (`PAGE_SIZE` do DRF em `settings/base.py`). */
export const PAGE_SIZE = 20;

/** Última página com registros; lista vazia ainda tem a página 1. */
export const lastPageOf = (count: number) =>
  Math.max(1, Math.ceil(count / PAGE_SIZE));
