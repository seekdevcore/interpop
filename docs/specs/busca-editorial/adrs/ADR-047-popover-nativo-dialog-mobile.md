# ADR-047: Popover API nativa + `<dialog>` mobile (sem biblioteca)

- **Date**: 2026-06-20
- **Status**: Accepted
- **Feature**: F-31 (filtros de busca) · **Tags**: frontend, ui-ux, a11y, performance

## Context

Os 3 controles de filtro da F-31 (autor/editoria/datas) precisam de overlays. O projeto **não tem** lib de popover/floating instalada (verificado em `package.json`). Opções: adicionar Radix/Floating UI (~bundle) ou usar primitivas nativas.

## Decision

Usar **primitivas nativas do browser**, sem nova dependência:

- **Desktop**: Popover API nativa (`popover="auto"`) + CSS anchor positioning para os 3 controles. Autor = combobox APG (`role=combobox` + `listbox`); editoria = `role=menu`/`menuitemradio`; datas = popover com `<input type=date>`.
- **Mobile (≤640px)**: **um único** `<dialog>` via `showModal()` agregando os 3 filtros — focus-trap, `Esc` e `::backdrop` nativos. `max-block-size:100dvh`, `padding-block-end: max(--sp-4, env(safe-area-inset-bottom))`, footer sticky→estático ao focar input (teclado virtual), `<meta viewport interactive-widget=resizes-content>`.
- Popovers carregados via `lazy()` (code-split) → fora do bundle inicial de `/buscar`.

## Consequences

- ✅ Zero dep nova; bundle budget da rota preservado.
- ✅ A11y "de fábrica" (focus-trap/Esc/scrim do `<dialog>`; semântica APG do combobox).
- ✅ `dvh`/safe-area resolvem o teclado virtual sem JS de medição.
- ❌ Popover API + CSS anchor têm baseline recente — exige fallback de posicionamento (`position:fixed` calculado) para browsers-alvo mais antigos; reavaliar no kickoff conforme o perfil de browsers.
- ❌ Combobox APG é trabalhoso de acertar (foco/`aria-activedescendant`) — coberto por teste a11y (axe + teclado).

## Links

- Feature: [F-31-DESIGN.md](../F-31-DESIGN.md) · Exceção a ADR-028 (combobox vetado só no `SearchInput`) · Tokens: ADR-029/030-UI
