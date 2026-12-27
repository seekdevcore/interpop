/**
 * Quem edita e exclui uma matéria ou um comentário. Mesma regra do backend
 * (`ArticleAccess` e `CommentDeleteAccess`): o que é da própria pessoa e o que
 * é de outra têm permissões diferentes.
 */
import type { PermissionCode } from '@/services/permissionService';

type Can = (code: PermissionCode) => boolean;
type Person = { id: string } | null;
interface Authored {
  author: { id: string };
}

export function articleAccess(can: Can, person: Person, article: Authored) {
  if (!person) return { canEdit: false, canDelete: false };
  const own = person.id === article.author.id;
  return {
    canEdit: can(own ? 'articles.manage_own' : 'articles.edit_others'),
    canDelete: can(own ? 'articles.manage_own' : 'articles.delete_others'),
  };
}

export function canDeleteComment(can: Can, person: Person, comment: Authored) {
  if (!person) return false;
  const own = person.id === comment.author.id;
  return can(own ? 'comments.delete_own' : 'comments.delete_others');
}
