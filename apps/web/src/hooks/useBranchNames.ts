import { useEffect, useState } from 'react';
import { publicCatalogService } from '@/services/public-catalog';
import { warehouseService } from '@/services/warehouse';

/**
 * Branch/warehouse id → display name for circulation pages. Librarians may not list
 * warehouses (403), so the public branch list is the base; staff who can read warehouses
 * add the internal ones.
 */
export function useBranchNames(): Map<string, string> {
  const [branchNames, setBranchNames] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    let active = true;
    void Promise.allSettled([publicCatalogService.getBranches(), warehouseService.getAll()]).then(([branches, warehouses]) => {
      if (!active) return;
      const names = new Map<string, string>();
      if (branches.status === 'fulfilled') for (const b of branches.value) names.set(b.id, b.name);
      if (warehouses.status === 'fulfilled' && Array.isArray(warehouses.value)) {
        for (const w of warehouses.value) names.set(w.id, w.name || w.code);
      }
      setBranchNames(names);
    });
    return () => { active = false; };
  }, []);
  return branchNames;
}
