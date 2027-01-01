/**
 * Saída da API do demo no formato dos serializers do DRF
 * (backend/apps/{users,articles,comments,moderation}/serializers.py).
 */
import type { DemoDb } from './db';
import { personPermissions } from './permissions';
import type {
  DemoArticle,
  DemoBan,
  DemoBanRequest,
  DemoComment,
  DemoUser,
  Role,
} from './fixtures';

/** `User.full_name` / `User.avatar_initial` (users/models.py). */
export const fullName = (u: DemoUser) =>
  `${u.first_name} ${u.last_name}`.trim();
export const avatarInitial = (u: DemoUser) =>
  (u.first_name.slice(0, 1) || u.email.slice(0, 1)).toUpperCase();

/** UserPublicSerializer. */
export function publicUser(u: DemoUser) {
  return {
    id: u.id,
    username: u.username,
    full_name: fullName(u),
    first_name: u.first_name,
    last_name: u.last_name,
    role: u.role,
    bio: u.bio,
    avatar: u.avatar,
    avatar_initial: avatarInitial(u),
    date_joined: u.date_joined,
    is_banned: u.is_banned,
  };
}

/** Cargos com 2FA obrigatória (`MFA_REQUIRED_ROLES`, ADR-049). */
export const MFA_REQUIRED_ROLES: ReadonlySet<Role> = new Set([
  'dev',
  'admin',
  'editor',
]);
export const mfaRequired = (u: DemoUser) => MFA_REQUIRED_ROLES.has(u.role);

/**
 * UserMeSerializer: o dono da conta. Soma ao público o e-mail, o estado do
 * 2FA e o que a pessoa pode fazer. Só sai nas rotas de /auth que devolvem a
 * própria conta; autor de artigo e de comentário continua com `publicUser`.
 */
export function meUser(db: DemoDb, u: DemoUser) {
  return {
    ...publicUser(u),
    email: u.email,
    mfa: {
      enabled: Boolean(u.mfa_confirmed_at),
      confirmed_at: u.mfa_confirmed_at ?? null,
      required: mfaRequired(u),
    },
    permissions: personPermissions(db.state.role_permissions, u),
  };
}

const publicUserOrNull = (db: DemoDb, id: string | null) => {
  const u = id ? db.findUser(id) : null;
  return u ? publicUser(u) : null;
};

/**
 * UserStaffSerializer (quem não vê e-mail): + contagens (publicados / não apagados) e se
 * quem está vendo já tem pedido de banimento em aberto para a pessoa.
 */
function staffUser(db: DemoDb, u: DemoUser, viewer: DemoUser) {
  const { articles, comments, banRequests } = db.state;
  return {
    ...publicUser(u),
    article_count: articles.filter(
      (a) => a.author_id === u.id && a.status === 'published',
    ).length,
    comment_count: comments.filter((c) => c.author_id === u.id && !c.is_deleted)
      .length,
    ban_requested: banRequests.some(
      (r) =>
        r.target_id === u.id &&
        r.requested_by_id === viewer.id &&
        r.status === 'pending',
    ),
  };
}

/** UserAdminSerializer (`users.view_email`): + e-mail e datas de acesso. */
function adminUser(db: DemoDb, u: DemoUser, viewer: DemoUser) {
  return {
    ...staffUser(db, u, viewer),
    email: u.email,
    last_login: u.last_login,
    updated_at: u.updated_at,
  };
}

/** A pessoa no Painel, com o e-mail só para quem pode vê-lo. */
export const panelUser = (db: DemoDb, u: DemoUser, viewer: DemoUser) =>
  (db.can(viewer, 'users.view_email') ? adminUser : staffUser)(db, u, viewer);

/** ArticleListSerializer (sem body; comment_count conta respostas também). */
export function articleListItem(db: DemoDb, a: DemoArticle) {
  const author = db.findUser(a.author_id);
  return {
    id: a.id,
    slug: a.slug,
    title: a.title,
    excerpt: a.excerpt,
    cover_image: a.cover_image,
    author: author ? publicUser(author) : null,
    category: db.state.categories.find((c) => c.id === a.category_id) ?? null,
    status: a.status,
    is_featured: a.is_featured,
    view_count: a.view_count,
    comment_count: db.state.comments.filter(
      (c) => c.article_id === a.id && !c.is_deleted,
    ).length,
    published_at: a.published_at,
    created_at: a.created_at,
  };
}

/** ArticleDetailSerializer. */
export function articleDetail(db: DemoDb, a: DemoArticle) {
  return {
    ...articleListItem(db, a),
    body: a.body,
    cover_caption: a.cover_caption,
    photos: a.photos,
    updated_at: a.updated_at,
    republished_at: a.republished_at,
    edited_at: a.edited_at,
    version: a.version,
  };
}

const byCreatedAsc = (x: DemoComment, y: DemoComment) =>
  x.created_at.localeCompare(y.created_at);

/** ReplySerializer: sem parent_id (write_only), sem replies. */
function replyOut(db: DemoDb, c: DemoComment, viewer: DemoUser | null) {
  const author = db.findUser(c.author_id);
  return {
    id: c.id,
    author: author ? publicUser(author) : null,
    content: c.content,
    created_at: c.created_at,
    likes_count: c.liked_by.length,
    is_liked: viewer ? c.liked_by.includes(viewer.id) : false,
  };
}

/** CommentSerializer: respostas não apagadas, mais antigas primeiro. */
export function commentOut(
  db: DemoDb,
  c: DemoComment,
  viewer: DemoUser | null,
) {
  const replies = db.state.comments
    .filter((r) => r.parent_id === c.id && !r.is_deleted)
    .sort(byCreatedAsc)
    .map((r) => replyOut(db, r, viewer));
  return {
    ...replyOut(db, c, viewer),
    replies_count: replies.length,
    replies,
  };
}

/** BanSerializer. */
export function banOut(db: DemoDb, b: DemoBan) {
  return {
    id: b.id,
    user: publicUserOrNull(db, b.user_id),
    banned_by: publicUserOrNull(db, b.banned_by_id),
    unbanned_by: publicUserOrNull(db, b.unbanned_by_id),
    reason: b.reason,
    trigger_message: b.trigger_message,
    created_at: b.created_at,
    expires_at: b.expires_at,
    is_active: b.is_active,
    unbanned_at: b.unbanned_at,
  };
}

/** BanRequestSerializer. */
export function banRequestOut(db: DemoDb, r: DemoBanRequest) {
  return {
    id: r.id,
    target: publicUserOrNull(db, r.target_id),
    requested_by: publicUserOrNull(db, r.requested_by_id),
    reason: r.reason,
    trigger_message: r.trigger_message,
    status: r.status,
    decided_by: publicUserOrNull(db, r.decided_by_id),
    decided_at: r.decided_at,
    decision_note: r.decision_note,
    created_at: r.created_at,
  };
}
