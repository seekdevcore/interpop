/**
 * Os códigos do front são os do backend. `permissionCatalog.json` é conferido
 * com o `permission_catalog.py` pelo teste `test_demo_permission_catalog.py`;
 * aqui a lista do front é conferida com ele.
 */
import { describe, expect, it } from 'vitest';
import catalog from '@/mocks/demo/permissionCatalog.json';
import { PERMISSION_CODES } from '../permissionService';

describe('PERMISSION_CODES', () => {
  it('são as permissões do catálogo, na mesma ordem', () => {
    expect([...PERMISSION_CODES]).toEqual(
      catalog.groups.flatMap((g) => g.permissions.map((p) => p.key)),
    );
  });
});
