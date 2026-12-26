/**
 * Papéis e permissões: o que cada papel pode fazer hoje, só para consulta.
 *
 * As regras valem no backend (permissions.py e views de cada app). Esta
 * tabela só as descreve: mudou lá, muda aqui e no teste.
 */
import { Check, Minus } from 'lucide-react';
import { ROLE_META } from '@/components/ui/roleMeta';
import type { ApiUser } from '@/services/authService';

type Role = ApiUser['role'];

const ROLES: Role[] = ['dev', 'admin', 'editor', 'user'];

const EVERYONE = ROLES;
const STAFF: Role[] = ['dev', 'admin', 'editor'];
const ADMINS: Role[] = ['dev', 'admin'];
const DEV_ONLY: Role[] = ['dev'];

const GROUPS: {
  title: string;
  description: string;
  rules: { label: string; roles: Role[] }[];
}[] = [
  {
    title: 'Comunidade',
    description: 'Comentários, usuários e banimentos.',
    rules: [
      { label: 'Comentar e curtir', roles: EVERYONE },
      { label: 'Excluir o próprio comentário', roles: EVERYONE },
      { label: 'Excluir comentário de outra pessoa', roles: ADMINS },
      { label: 'Ver a lista de usuários', roles: STAFF },
      { label: 'Ver o e-mail dos usuários', roles: ADMINS },
      { label: 'Solicitar banimento de leitor ou editor', roles: STAFF },
      { label: 'Aprovar ou rejeitar pedidos de banimento', roles: ADMINS },
      { label: 'Banir e desbanir leitor ou editor', roles: ADMINS },
      { label: 'Banir e desbanir admin', roles: DEV_ONLY },
    ],
  },
  {
    title: 'Publicações',
    description: 'Criação e edição de matérias.',
    rules: [
      { label: 'Criar publicações e ver rascunhos', roles: STAFF },
      { label: 'Editar e excluir as próprias publicações', roles: STAFF },
      {
        label: 'Editar e excluir publicações de outras pessoas',
        roles: ADMINS,
      },
    ],
  },
  {
    title: 'Administração',
    description: 'Acesso às telas do Painel.',
    rules: [
      { label: 'Entrar no Painel', roles: STAFF },
      { label: 'Ver métricas', roles: ADMINS },
    ],
  },
];

export function RolesPermissions() {
  return (
    <section className="admin__section" aria-labelledby="roles-heading">
      <div>
        <h2 id="roles-heading">Papéis e permissões</h2>
        <p className="admin__section-hint">
          O que cada papel pode fazer hoje. Esta tela é só para consulta. A
          conta de dev nunca pode ser banida.
        </p>
      </div>

      <div className="admin__table-wrapper">
        <table className="admin__roles">
          <caption className="admin__sr-only">
            Permissões de cada papel na plataforma
          </caption>
          <thead>
            <tr>
              <th scope="col">Permissão</th>
              {ROLES.map((role) => (
                <th key={role} scope="col">
                  {ROLE_META[role].label}
                </th>
              ))}
            </tr>
          </thead>
          {GROUPS.map((group) => (
            <tbody key={group.title}>
              <tr className="admin__roles-group">
                <th scope="rowgroup" colSpan={ROLES.length + 1}>
                  {group.title}
                  <span>{group.description}</span>
                </th>
              </tr>
              {group.rules.map((rule) => (
                <tr key={rule.label}>
                  <th scope="row">{rule.label}</th>
                  {ROLES.map((role) => {
                    const allowed = rule.roles.includes(role);
                    const Icon = allowed ? Check : Minus;
                    return (
                      <td key={role}>
                        <span
                          className={`admin__roles-mark ${allowed ? 'admin__roles-mark--yes' : ''}`}
                        >
                          <Icon size={16} aria-hidden="true" />
                          <span className="admin__sr-only">
                            {allowed ? 'Permitido' : 'Não permitido'}
                          </span>
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </section>
  );
}
