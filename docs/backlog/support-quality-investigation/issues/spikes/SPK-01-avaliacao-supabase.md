# SPK-01 — Supabase entra na stack do Interpop?

> **Type**: Spike (time-boxed investigation)
> **Time-box**: 3 dias (Sprint 6, sob gatilho) — análise de cenários já concluída
> **Status**: ✅ Concluded (decisão registrada; POC do cenário A adiado sob gatilho)
> **Sprint**: 6 (planejado, gatilhado)

---

## Question / hypothesis

**Supabase deve entrar na stack do Interpop e, se sim, em qual papel?** A pergunta surgiu no fechamento da Sprint 4: "vamos usar Supabase + Cloudflare + Hostinger". Anti-sycophancy aplicada de saída — Cloudflare (ADR-003) e Hostinger (ADR-005) já são lei; a única decisão real é **Supabase**. A investigação separou três cenários falsificáveis, com custos de retrabalho muito diferentes:

| Cenário            | Papel                                        | Impacto                                                                      |
| ------------------ | -------------------------------------------- | ---------------------------------------------------------------------------- |
| **(A)** Suplemento | Storage de capas / pgvector / Edge Functions | Zero impacto no que existe                                                   |
| **(B)** DB managed | Substitui Postgres self-hosted               | Quebra ADRs 018/019/021b da busca; exige Pro tier; latência WAN no read-path |
| **(C)** Replatform | Substitui Django (PostgREST + Auth + RLS)    | Joga fora ~60 commits + invalida ADRs 001-014                                |

## Traceability ↑ (what triggered it)

| Triggered by            | ID                             | Where                                                                               |
| ----------------------- | ------------------------------ | ----------------------------------------------------------------------------------- |
| Fechamento de feature   | EP-10 (busca) / Sprint 4       | [sprint-4-busca-editorial.md](../../../sprints/sprint-4-busca-editorial.md)         |
| Sprint de descoberta    | Sprint 6                       | [sprint-6-supabase-evaluation.md](../../../sprints/sprint-6-supabase-evaluation.md) |
| Reabertura do cenário B | proposta do owner (2026-06-20) | [STATE — decisões ativas](../../../../specs/project/STATE.md)                       |

## Findings ↓ (the deliverable — knowledge, not code)

| Outcome                                                                                     | Reference                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ADR produzida (cenário A adiado, com gatilhos)                                              | [ADR-015 — Supabase evaluation deferred](../../../../planning/adrs/ADR-015-supabase-evaluation-deferred.md)                                                                                                                                                                                                               |
| ADR produzida (cenário B rejeitado, 4 especialistas isolados convergindo em Postgres local) | [ADR-016 — Postgres local no VPS confirmado](../../../../planning/adrs/ADR-016-db-postgres-vps-supabase-cenario-b-rejeitado.md)                                                                                                                                                                                           |
| Recomendação                                                                                | **Cenário A adiado** sob gatilhos explícitos (disco KVM ≥70%, demanda concreta de pgvector/real-time, Sprint 5 fechado + janela); **cenário B rejeitado** (latência WAN degrada LCP/SEO, Django já é dono de auth/API/admin, LGPD prefere dado no VPS-BR, custo previsível); **cenário C inviável** sem razão de produto. |
| Follow-up desacoplado                                                                       | capas de artigo → Cloudflare CDN (único valor real do Supabase Storage), resolvido sem adotar a plataforma — alinha com ADR-003                                                                                                                                                                                           |
| Unblocks                                                                                    | preserva 60 commits da US30.1 + 35 ADRs da busca; mantém previsibilidade de custo; decisão registrada com gatilho (não esquecida)                                                                                                                                                                                         |

### POC restante (sob gatilho, time-box 3 dias)

Quando um gatilho disparar, o spike executa **apenas o cenário A**: (1) POC Supabase Storage — subir 1 capa, servir via CDN, comparar latência vs nginx local → produz ADR-046; (2) análise de custo pgvector; (3) análise de custo Edge Functions. Não-objetivos: migrar Postgres, migrar Django auth, refazer admin.

> **Spike DoD**: pergunta respondida dentro do time-box → ADRs 015 + 016 escritas → as decisões de stack podem proceder. Pré-condições inegociáveis se algum dia entrar (ADR-016): região `sa-east-1` + DPA assinado + AWS no RoPA + co-localização app↔DB.
