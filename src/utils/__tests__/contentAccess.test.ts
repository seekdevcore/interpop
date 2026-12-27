/**
 * Quem edita e exclui uma matéria ou um comentário (ADR-054). As mesmas
 * perguntas de `ArticleAccess` e `CommentDeleteAccess` no backend: a matéria
 * própria e a de outra pessoa têm permissões diferentes, e editar e excluir a
 * dos outros também.
 */
import { describe, expect, it } from 'vitest';
import type { PermissionCode } from '@/services/permissionService';
import { articleAccess, canDeleteComment } from '../contentAccess';

const OWN = { author: { id: 'eu' } };
const OTHERS = { author: { id: 'outra' } };
const me = { id: 'eu' };
const having =
  (...codes: PermissionCode[]) =>
  (code: PermissionCode) =>
    codes.includes(code);

describe('articleAccess', () => {
  it('a própria: "Editar e excluir as próprias publicações"', () => {
    expect(articleAccess(having('articles.manage_own'), me, OWN)).toEqual({
      canEdit: true,
      canDelete: true,
    });
    expect(
      articleAccess(
        having('articles.edit_others', 'articles.delete_others'),
        me,
        OWN,
      ),
    ).toEqual({ canEdit: false, canDelete: false });
  });

  it('a dos outros: editar e excluir são separados', () => {
    expect(articleAccess(having('articles.edit_others'), me, OTHERS)).toEqual({
      canEdit: true,
      canDelete: false,
    });
    expect(articleAccess(having('articles.delete_others'), me, OTHERS)).toEqual(
      { canEdit: false, canDelete: true },
    );
    expect(articleAccess(having('articles.manage_own'), me, OTHERS)).toEqual({
      canEdit: false,
      canDelete: false,
    });
  });

  it('sem sessão, nada', () => {
    expect(articleAccess(having(), null, OWN)).toEqual({
      canEdit: false,
      canDelete: false,
    });
  });
});

describe('canDeleteComment', () => {
  it('o próprio e o dos outros têm permissões diferentes', () => {
    expect(canDeleteComment(having('comments.delete_own'), me, OWN)).toBe(true);
    expect(canDeleteComment(having('comments.delete_own'), me, OTHERS)).toBe(
      false,
    );
    expect(canDeleteComment(having('comments.delete_others'), me, OTHERS)).toBe(
      true,
    );
    expect(canDeleteComment(having(), null, OWN)).toBe(false);
  });
});
