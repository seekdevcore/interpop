/**
 * Carga do globo do hero (Fatia 7, ADR-051).
 *
 * O modo é decidido na montagem:
 * - `static`: economia de dados ligada; só o pôster, o chunk nunca vem;
 * - `still`: movimento reduzido; o chunk desenha um quadro parado e completo;
 * - `motion`: o chunk gira o globo e cresce os arcos.
 *
 * O chunk (`globeMotion.ts`) sai do pacote de entrada pelo `import()` e tem
 * uma promessa só, como o `loadGsap` (ADR-050): duas montagens dividem o
 * mesmo pedido, e um pedido que falha pode ser tentado de novo.
 */
import type * as GlobeMotionModule from './globeMotion';

export type GlobeMode = 'static' | 'still' | 'motion';

export function globeMode({
  saveData,
  reducedMotion,
}: {
  saveData: boolean;
  reducedMotion: boolean;
}): GlobeMode {
  if (saveData) return 'static';
  return reducedMotion ? 'still' : 'motion';
}

/** `navigator.connection.saveData` (só Chromium tem; nos outros, falso). */
export function saveDataOn(): boolean {
  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean };
  };
  return nav.connection?.saveData === true;
}

export function makeOnceLoader<T>(importer: () => Promise<T>) {
  let pending: Promise<T> | null = null;
  let loaded: T | null = null;
  return {
    load(): Promise<T> {
      if (!pending) {
        pending = importer().then(
          (mod) => {
            loaded = mod;
            return mod;
          },
          (err: unknown) => {
            pending = null;
            throw err;
          },
        );
      }
      return pending;
    },
    loaded(): T | null {
      return loaded;
    },
  };
}

const motionLoader = makeOnceLoader<typeof GlobeMotionModule>(
  () => import('./globeMotion'),
);

export function loadGlobeMotion(): Promise<typeof GlobeMotionModule> {
  return motionLoader.load();
}
