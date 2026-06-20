# ADR-008: DPO designado — Gabriel Marques

## Status

Accepted.

## Context

LGPD art. 41 exige Encarregado de Proteção de Dados (DPO/EPD) com canal de contato público para titulares.

## Decision

**Gabriel Marques** atua como DPO. Email público: **`privacidade.interpop@gmail.com`** (a ser criado).

## Consequences

**Positivas:**

- Função acumulada por simplicidade operacional em equipe pequena.
- Email separado de `noreply@interpop.cc` garante separação operacional (DPO recebe pedidos de titulares; SMTP transacional não).

**Trade-off:**

- Acumular DPO + admin + dev em uma pessoa — aceito até equipe crescer.

**Quando redesignar:**

- Contratar advogado/compliance dedicado, OU
- Equipe passar de 10 pessoas.

## Cross-ref

- Página pública: `/privacidade` (declara DPO + email).
- Email a criar: `privacidade.interpop@gmail.com`.
- Fonte: `Improvement-system.md §1.5 ADR-008`.
