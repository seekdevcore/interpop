# ADR-007: Cloudflare Turnstile (não reCAPTCHA) para anti-bot

## Status

Accepted.

## Context

Endpoints sensíveis (newsletter subscribe, comentário após 3 com link, password reset) precisam de anti-bot. Opções: Turnstile, reCAPTCHA, hCaptcha, honeypot.

## Decision

**Cloudflare Turnstile** — invisível, sem cookie, integrado nativamente com Cloudflare (ADR-003).

## Consequences

**Positivas:**

- Gratuito.
- Sem cookie = NÃO dispara banner LGPD.
- Invisível para 95% dos usuários (challenge só se score baixo).

**Trade-off:**

- Dependência adicional do Cloudflare. Aceito porque Cloudflare já é dependência crítica (CDN + WAF).
- reCAPTCHA exige cookie do Google e degrada UX com challenges visuais.

## Cross-ref

- Implementação: pendente (depende de Cloudflare ativo — ADR-003).
- Fonte: `Improvement-system.md §1.5 ADR-007`.
