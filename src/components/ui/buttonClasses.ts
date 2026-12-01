// Classes do Button, compartilhadas com o ButtonLink (link com cara de botão).

// inverse: fundo branco e texto azul-marinho, para superfícies escuras
// (rodapé, cartão da página Newsletter). Lá o primary some (1,1:1).
export type ButtonVariant = 'primary' | 'outline' | 'ghost' | 'inverse';
export type ButtonSize = 'sm' | 'md' | 'lg';

export function buttonClasses(
  variant: ButtonVariant,
  size: ButtonSize,
  extra: string,
  { full = false, motion = false, fill = false } = {},
) {
  return [
    'btn',
    `btn--${variant}`,
    `btn--${size}`,
    full && 'btn--full',
    motion && 'btn--mo',
    fill && 'btn--fill-on',
    extra,
  ]
    .filter(Boolean)
    .join(' ');
}
