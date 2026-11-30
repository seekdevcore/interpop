import { RoleLabel } from './RoleLabel';
import type { Role } from './roleMeta';
import './RoleBadge.css';

/** Selo do cargo (ícone + nome). Usado no menu do usuário e no /perfil. */
export function RoleBadge({ role }: { role: Role }) {
  return (
    <span className={`role-badge role-badge--${role}`}>
      <RoleLabel role={role} />
    </span>
  );
}
