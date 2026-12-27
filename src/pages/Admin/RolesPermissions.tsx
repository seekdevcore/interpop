/**
 * Papéis e permissões (ADR-054): o que cada cargo pode fazer, com um botão por
 * célula. A lista, os valores e as travas vêm da API; aqui só há o visual.
 */
import { useId, useState } from 'react';
import {
  Check,
  FileText,
  Lock,
  Minus,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ROLE_META } from '@/components/ui/roleMeta';
import type {
  PermissionGroup,
  PermissionRow,
  PermissionTable,
  RoleKey,
} from '@/services/permissionService';
import { TabList, TabPanel } from './Tabs';
import {
  usePermissionTable,
  type PermissionTableState,
  type RoleColumn,
} from './usePermissionTable';
import './RolesPermissions.css';

const OVERVIEW = 'geral';

const GROUP_ICONS: Record<string, LucideIcon> = {
  community: Users,
  articles: FileText,
  admin: SlidersHorizontal,
};

/** Só o que continua verdade quando as permissões mudam. */
const ROLE_TEXT: Record<RoleKey, { kicker: string; text: string }> = {
  dev: {
    kicker: 'Acesso técnico',
    text: 'Tem sempre todas as permissões, e a conta nunca pode ser banida.',
  },
  admin: {
    kicker: 'Acesso de gestão',
    text: 'Para quem cuida do site. Só o dev muda as permissões deste cargo.',
  },
  editor: {
    kicker: 'Acesso editorial',
    text: 'Para quem escreve e publica matérias.',
  },
  user: {
    kicker: 'Acesso de leitura',
    text: 'Toda conta nova começa neste cargo. Por isso, ele só pode ter as permissões de comentário.',
  },
};

const INACTIVE = 'Não vale enquanto “Entrar no Painel” estiver desligada.';

const listOf = new Intl.ListFormat('pt-BR');

const GroupIcon = ({ group, size }: { group: string; size: number }) => {
  const Icon = GROUP_ICONS[group] ?? ShieldCheck;
  return <Icon size={size} aria-hidden="true" />;
};

interface ToggleProps {
  state: PermissionTableState;
  row: PermissionRow;
  role: RoleColumn;
}

/** Travada, a célula continua recebendo foco: apertar mostra o motivo. */
function Toggle({ state, row, role }: ToggleProps) {
  const hintId = useId();
  const on = state.isOn(row, role.key);
  const locked = row.roles[role.key].lock_reason;
  const hint = [locked, state.isInactive(row, role.key) && INACTIVE]
    .filter(Boolean)
    .join(' ');
  const Icon = on ? Check : Minus;
  return (
    <>
      <button
        type="button"
        className="admin-perms__toggle"
        aria-pressed={on}
        aria-label={`${row.label}: ${role.label}`}
        aria-disabled={locked ? true : undefined}
        aria-describedby={hint ? hintId : undefined}
        title={hint || undefined}
        onClick={() => void state.press(row, role)}
      >
        <Icon size={16} aria-hidden="true" />
        {locked && (
          <span className="admin-perms__lock">
            <Lock size={10} strokeWidth={2.5} aria-hidden="true" />
          </span>
        )}
      </button>
      {hint && (
        <span id={hintId} hidden>
          {hint}
        </span>
      )}
    </>
  );
}

/** O motivo da trava ou da recusa. O anúncio sai pela região `status`. */
function Notice({ role, text }: { role?: string; text: string }) {
  return (
    <p className="admin-perms__notice">
      <Lock size={14} aria-hidden="true" />
      <span>
        {role && <strong>{role}: </strong>}
        {text}
      </span>
    </p>
  );
}

interface ViewProps {
  state: PermissionTableState;
  table: PermissionTable;
}

function MatrixRow({
  state,
  roles,
  row,
}: {
  state: PermissionTableState;
  roles: RoleColumn[];
  row: PermissionRow;
}) {
  const inactive = roles.filter((role) => state.isInactive(row, role.key));
  const notice = state.notice?.permission === row.key ? state.notice : null;
  return (
    <>
      <tr>
        <th scope="row">
          {row.label}
          {inactive.length > 0 && (
            <small className="admin-perms__inactive">
              Não vale para {listOf.format(inactive.map((role) => role.label))}:
              “Entrar no Painel” está desligada.
            </small>
          )}
        </th>
        {roles.map((role) => (
          <td key={role.key}>
            <Toggle state={state} row={row} role={role} />
          </td>
        ))}
      </tr>
      {notice && (
        <tr className="admin-perms__notice-row">
          <td colSpan={roles.length + 1}>
            <Notice role={notice.role.label} text={notice.text} />
          </td>
        </tr>
      )}
    </>
  );
}

function Overview({ state, table: { roles, groups } }: ViewProps) {
  return (
    <>
      <div className="admin-perms__intro">
        <div>
          <h3>Comparativo geral</h3>
          <p>Aperte um indicador para conceder ou remover a permissão.</p>
        </div>
        <ul className="admin-perms__legend">
          <li>
            <Check size={14} aria-hidden="true" /> Permitido
          </li>
          <li>
            <Minus size={14} aria-hidden="true" /> Sem permissão
          </li>
          <li>
            <Lock size={12} aria-hidden="true" /> Travado: aperte para ver o
            motivo
          </li>
        </ul>
      </div>
      <table className="admin-perms__matrix">
        <caption className="admin__sr-only">Permissões de cada cargo</caption>
        <thead>
          <tr>
            <th scope="col">Permissão</th>
            {roles.map((role) => (
              <th key={role.key} scope="col">
                {ROLE_META[role.key].label}
              </th>
            ))}
          </tr>
        </thead>
        {groups.map((group) => (
          <tbody key={group.key}>
            <tr className="admin-perms__group-row">
              <th scope="rowgroup" colSpan={roles.length + 1}>
                <span className="admin-perms__group-title">
                  <GroupIcon group={group.key} size={18} />
                  <span>
                    {group.label}
                    <small>{group.description}</small>
                  </span>
                </span>
              </th>
            </tr>
            {group.permissions.map((row) => (
              <MatrixRow key={row.key} state={state} roles={roles} row={row} />
            ))}
          </tbody>
        ))}
      </table>
    </>
  );
}

function GroupCard({
  state,
  group,
  role,
}: {
  state: PermissionTableState;
  group: PermissionGroup;
  role: RoleColumn;
}) {
  return (
    <section className="admin-perms__card">
      <span className="admin-perms__card-icon">
        <GroupIcon group={group.key} size={16} />
      </span>
      <h4>{group.label}</h4>
      <p>{group.description}</p>
      <ul>
        {group.permissions.map((row) => (
          <li key={row.key}>
            <Toggle state={state} row={row} role={role} />
            <div>
              <span>{row.label}</span>
              {state.isInactive(row, role.key) && (
                <small className="admin-perms__inactive">{INACTIVE}</small>
              )}
              {state.notice?.permission === row.key && (
                <Notice text={state.notice.text} />
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function RoleView({
  state,
  table: { groups },
  role,
}: ViewProps & { role: RoleColumn }) {
  const { Icon } = ROLE_META[role.key];
  const { kicker, text } = ROLE_TEXT[role.key];
  const rows = groups.flatMap((group) => group.permissions);
  // Conta o que vale, não o que está só guardado.
  const active = rows.filter(
    (row) => state.isOn(row, role.key) && !state.isInactive(row, role.key),
  );
  return (
    <>
      <div className="admin-perms__summary">
        <span className="admin-perms__symbol">
          <Icon size={22} aria-hidden="true" />
        </span>
        <div>
          <p className="admin-perms__kicker">{kicker}</p>
          <h3>{role.label}</h3>
          <p>{text}</p>
        </div>
        <p className="admin-perms__count">
          <strong>{active.length}</strong> de {rows.length} permissões
        </p>
      </div>
      <div className="admin-perms__cards">
        {groups.map((group) => (
          <GroupCard key={group.key} state={state} group={group} role={role} />
        ))}
      </div>
    </>
  );
}

export function RolesPermissions() {
  const state = usePermissionTable();
  const { table, failed, retry, announcement, clearNotice } = state;
  const [tab, setTab] = useState<string>(OVERVIEW);

  return (
    <section className="admin-perms" aria-labelledby="roles-heading">
      <header className="admin-perms__header">
        <span className="admin-perms__mark">
          <ShieldCheck size={22} aria-hidden="true" />
        </span>
        <div>
          <p className="admin-perms__kicker">Controle de acesso</p>
          <h2 id="roles-heading">Papéis e permissões</h2>
          <p>Defina o que cada cargo pode acessar e gerenciar no site.</p>
        </div>
        <p className="admin-perms__pill">As mudanças valem na hora</p>
      </header>

      {/* Sempre na página: região criada já com texto não é anunciada. */}
      <div role="status" className="admin__sr-only">
        {announcement.text && (
          <span key={announcement.id}>{announcement.text}</span>
        )}
      </div>

      {failed && (
        <div className="admin-perms__state" role="alert">
          <p>Não foi possível carregar as permissões.</p>
          <Button variant="outline" size="sm" onClick={retry}>
            Tentar de novo
          </Button>
        </div>
      )}
      {!failed && !table && <p className="admin-perms__state">Carregando…</p>}

      {table && (
        <>
          <TabList
            id="roles"
            label="Permissões por cargo"
            selected={tab}
            onSelect={(key) => {
              setTab(key);
              clearNotice();
            }}
            items={[{ key: OVERVIEW, label: 'Geral' }, ...table.roles]}
          />
          <TabPanel id="roles" tab={OVERVIEW} active={tab === OVERVIEW}>
            <Overview state={state} table={table} />
          </TabPanel>
          {table.roles.map((role) => (
            <TabPanel
              key={role.key}
              id="roles"
              tab={role.key}
              active={tab === role.key}
            >
              <RoleView state={state} table={table} role={role} />
            </TabPanel>
          ))}
        </>
      )}
    </section>
  );
}
