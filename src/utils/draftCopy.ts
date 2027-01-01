/**
 * Cópia local do editor de publicação (P4): o que a pessoa está escrevendo,
 * guardado só neste navegador, uma por pessoa e por matéria.
 *
 * É apagada ao salvar e quando a pessoa sai da conta. Sessão expirada não é
 * sair da conta: a cópia fica, porque é quando ela mais faz falta.
 *
 * O armazenamento pode estar cheio ou bloqueado: nada aqui lança, e
 * `writeDraftCopy` diz se guardou de verdade.
 */
const PREFIX = 'interpop-rascunho';

export interface DraftCopy<Form extends object = Record<string, unknown>> {
  form: Partial<Form>;
  /** Data ISO da última gravação. */
  savedAt: string;
  /** Havia capa nova escolhida; a imagem não cabe na cópia. */
  hadCover: boolean;
  /** Havia foto nova na biblioteca; também não cabe. */
  hadPhotos: boolean;
}

/** `article`: id da matéria; `null` na matéria que ainda não foi salva. */
const keyOf = (user: string, article: string | null) =>
  `${PREFIX}:${user}:${article ?? 'nova'}`;

export function readDraftCopy<Form extends object>(
  user: string,
  article: string | null,
): DraftCopy<Form> | null {
  try {
    const copy = JSON.parse(localStorage.getItem(keyOf(user, article)) ?? '');
    return copy?.form && typeof copy.savedAt === 'string' ? copy : null;
  } catch {
    return null;
  }
}

/** `false` quando o navegador não deixou guardar. */
export function writeDraftCopy<Form extends object>(
  user: string,
  article: string | null,
  copy: DraftCopy<Form>,
): boolean {
  try {
    localStorage.setItem(keyOf(user, article), JSON.stringify(copy));
    return true;
  } catch {
    return false;
  }
}

export function removeDraftCopy(user: string, article: string | null): void {
  try {
    localStorage.removeItem(keyOf(user, article));
  } catch {
    /* bloqueado: não há cópia para apagar */
  }
}

/** Ao sair da conta: todas as cópias da pessoa, de qualquer matéria. */
export function removeDraftCopiesOf(user: string): void {
  try {
    Object.keys(localStorage)
      .filter((key) => key.startsWith(`${PREFIX}:${user}:`))
      .forEach((key) => localStorage.removeItem(key));
  } catch {
    /* bloqueado: não há cópia para apagar */
  }
}
