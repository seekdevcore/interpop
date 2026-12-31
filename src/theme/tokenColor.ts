/**
 * Valor de um token de cor no tema atual, para quem não lê `var()`: o canvas
 * do globo e o GSAP. O valor reserva vale quando o CSS não carregou.
 */
export function tokenColor(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return value || fallback;
}
