import type { ApiUser } from '@/services/authService';

/** Linha abaixo do nome: o editor não recebe e-mail da API (U11), vê o @. */
export const userHandle = (user: ApiUser) => user.email ?? `@${user.username}`;
