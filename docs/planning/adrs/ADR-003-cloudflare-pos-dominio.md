# ADR-003: Cloudflare Free após registro do domínio

## Status

Accepted.

## Context

Cloudflare Free fornece edge cache + compressão Brotli/AVIF + proteção DDoS básica sem custo. Mas exige domínio próprio configurado.

## Decision

Configurar Cloudflare Free **somente após** comprar `interpop.cc` (ou domínio definitivo). NÃO configurar antes.

## Consequences

**Positivas:**

- Sem trabalho desperdiçado pré-domínio.
- Setup leva 15min quando domínio existir.

**Trade-off:**

- KVM 1 sem Cloudflare é vulnerável ao primeiro share viral (provavelmente derruba). Mitigação: deploy só vai ao ar com Cloudflare configurado simultaneamente.

## Cross-ref

- Implementação: pendente (depende de domain registration).
- Fonte: `Improvement-system.md §1.5 ADR-003`.
- Relacionado: [ADR-007](./ADR-007-cloudflare-turnstile.md) (depende de Cloudflare).
