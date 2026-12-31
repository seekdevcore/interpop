const FILES = import.meta.glob<string>('../../assets/sobre/*.{avif,webp}', {
  eager: true,
  query: '?url',
  import: 'default',
});
const WIDTHS = [800, 1200, 1536];

type PhotoName = 'about-editorial' | 'kpop-soft-power';

const urlOf = (name: PhotoName, width: number, ext: string) =>
  FILES[`../../assets/sobre/${name}-${width}.${ext}`];
const srcSet = (name: PhotoName, ext: string) =>
  WIDTHS.map((w) => `${urlOf(name, w, ext)} ${w}w`).join(', ');

interface AboutPhotoProps {
  name: PhotoName;
  alt: string;
  /** Largura em que a foto é desenhada, já contando o corte do CSS. */
  sizes: string;
  /** Foto da abertura: carrega na frente. As outras esperam a rolagem. */
  priority?: boolean;
}

/** Foto da página Sobre, em AVIF com WEBP de reserva. */
export function AboutPhoto({ name, alt, sizes, priority }: AboutPhotoProps) {
  return (
    <picture>
      <source type="image/avif" srcSet={srcSet(name, 'avif')} sizes={sizes} />
      <img
        loading={priority ? undefined : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
        srcSet={srcSet(name, 'webp')}
        sizes={sizes}
        src={urlOf(name, 1200, 'webp')}
        width={1536}
        height={1024}
        alt={alt}
      />
    </picture>
  );
}
