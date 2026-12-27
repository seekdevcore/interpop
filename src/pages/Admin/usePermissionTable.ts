/**
 * A tabela de permissões por cargo (ADR-054): carrega, muda uma célula e
 * guarda o que a tela precisa dizer. Quem decide é sempre o servidor.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  permissionService,
  type PermissionCell,
  type PermissionChange,
  type PermissionRow,
  type PermissionTable,
  type RoleKey,
} from '@/services/permissionService';
import { extractApiError } from '@/utils/extractApiError';
import { useRefusal } from './useRefusal';

export type RoleColumn = PermissionTable['roles'][number];

/** Motivo à vista, junto da última célula apertada. */
interface Notice {
  permission: string;
  role: RoleColumn;
  text: string;
}

const SAVE_FAILED = 'Não foi possível salvar. Tente de novo.';

const cellId = (role: RoleKey, permission: string) => `${role}:${permission}`;

const withCell = (
  table: PermissionTable,
  { role, permission, allowed, lock_reason }: PermissionChange & PermissionCell,
): PermissionTable => ({
  ...table,
  groups: table.groups.map((group) => ({
    ...group,
    permissions: group.permissions.map((row) =>
      row.key === permission
        ? { ...row, roles: { ...row.roles, [role]: { allowed, lock_reason } } }
        : row,
    ),
  })),
});

export function usePermissionTable() {
  const [table, setTable] = useState<PermissionTable | null>(null);
  const [attempt, setAttempt] = useState(1);
  const [failedAttempt, setFailedAttempt] = useState(0);
  /** Células à espera do servidor, já com o valor novo. */
  const [saving, setSaving] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const [announcement, setAnnouncement] = useState({ id: 0, text: '' });
  const saved = useRef(0);
  const noteRefusal = useRefusal();

  const fetchTable = useCallback(async () => {
    let before: number;
    let fresh: PermissionTable;
    do {
      // Se algo foi salvo durante a busca, a resposta pode ser a de antes.
      before = saved.current;
      ({ data: fresh } = await permissionService.table());
    } while (before !== saved.current);
    return fresh;
  }, []);

  useEffect(() => {
    fetchTable()
      .then(setTable)
      .catch((err: unknown) => {
        setFailedAttempt(attempt);
        noteRefusal(err);
      });
  }, [fetchTable, attempt, noteRefusal]);

  /** O id novo faz o leitor de tela repetir um texto igual ao anterior. */
  const announce = (text: string) =>
    setAnnouncement(({ id }) => ({ id: id + 1, text }));

  const isOn = (row: PermissionRow, role: RoleKey) =>
    saving[cellId(role, row.key)] ?? row.roles[role].allowed;

  const panelAccess = table?.groups
    .flatMap((group) => group.permissions)
    .find((row) => row.key === 'panel.access');

  /** Ligada, mas sem valer: o cargo não entra no Painel. */
  const isInactive = (row: PermissionRow, role: RoleKey) =>
    row.needs_panel &&
    isOn(row, role) &&
    !!panelAccess &&
    !isOn(panelAccess, role);

  async function press(row: PermissionRow, role: RoleColumn) {
    const id = cellId(role.key, row.key);
    if (id in saving) return;

    const say = (text: string) =>
      setNotice({ permission: row.key, role, text });
    const name = `${row.label}: ${role.label}`;
    const { allowed: current, lock_reason: locked } = row.roles[role.key];
    if (locked) {
      say(locked);
      announce(`${name}. ${locked}`);
      return;
    }

    setNotice(null);
    announce('');
    setSaving((cells) => ({ ...cells, [id]: !current }));
    try {
      const { data } = await permissionService.change({
        role: role.key,
        permission: row.key,
        allowed: !current,
      });
      saved.current += 1;
      setTable((now) => now && withCell(now, data));
      const result = data.allowed ? 'concedida' : 'removida';
      const lock = data.lock_reason;
      if (lock) say(lock);
      announce(`${name}, permissão ${result}.${lock ? ` ${lock}` : ''}`);
    } catch (err) {
      const reason = extractApiError(err, SAVE_FAILED);
      say(reason);
      announce(`${name}, nada mudou. ${reason}`);
      // Recusa: a tabela à vista pode estar velha.
      if (noteRefusal(err))
        fetchTable()
          .then(setTable)
          .catch(() => {});
    } finally {
      setSaving((cells) => {
        const others = { ...cells };
        delete others[id];
        return others;
      });
    }
  }

  return {
    /** `null` até a primeira resposta. */
    table,
    failed: failedAttempt === attempt,
    retry: () => setAttempt((n) => n + 1),
    isOn,
    isInactive,
    press,
    notice,
    clearNotice: () => {
      setNotice(null);
      announce('');
    },
    announcement,
  };
}

export type PermissionTableState = ReturnType<typeof usePermissionTable>;
