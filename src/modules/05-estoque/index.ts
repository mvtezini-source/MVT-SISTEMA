import { Router } from 'express';
import { ErpModule, ModuleContext } from '../../core/module-registry';
import { authMiddleware, requireModule, requirePermission } from '../../core/auth';
import { withTransaction } from '../../core/db';

export const estoqueModule: ErpModule = {
  id: 'estoque',
  name: 'Estoque',
  version: '1.0.0',
  description: 'Saldo por produto, filial e depósito, entradas, saídas, transferências, devoluções, ajustes e inventário.',
  dependencies: ['admin', 'produtos-servicos'],
  permissions: [
    { code: 'estoque.consultar', description: 'Consultar saldos e movimentações de estoque' },
    { code: 'estoque.movimentar', description: 'Realizar entradas, saídas, transferências e ajustes' },
  ],
  menuEntries: [
    { id: 'estoque', label: 'Estoque', path: '/estoque', icon: 'Boxes', order: 30 },
  ],
  migrations: [
    {
      id: '001_stock',
      sql: `
        CREATE TABLE IF NOT EXISTS stock_balances (
          company_id INTEGER NOT NULL,
          branch_id INTEGER NOT NULL,
          warehouse TEXT NOT NULL DEFAULT 'PRINCIPAL',
          item_id INTEGER NOT NULL,
          quantity REAL NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          PRIMARY KEY (company_id, branch_id, warehouse, item_id)
        );

        CREATE TABLE IF NOT EXISTS stock_movements (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          company_id INTEGER NOT NULL,
          branch_id INTEGER NOT NULL,
          warehouse TEXT NOT NULL DEFAULT 'PRINCIPAL',
          item_id INTEGER NOT NULL,
          type TEXT NOT NULL CHECK (type IN ('ENTRADA', 'SAIDA', 'TRANSFERENCIA', 'DEVOLUCAO', 'AJUSTE', 'INVENTARIO')),
          quantity REAL NOT NULL,
          unit_cost REAL NOT NULL DEFAULT 0,
          origin_module TEXT,
          origin_id TEXT,
          reason TEXT,
          user_id INTEGER,
          reference_key TEXT UNIQUE,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
      `,
    },
  ],
  registerOperations({ db, bus }: ModuleContext) {
    bus.register('estoque.movimentar', (p: {
      companyId: number;
      branchId: number;
      warehouse?: string;
      itemId: number;
      type: 'ENTRADA' | 'SAIDA' | 'TRANSFERENCIA' | 'DEVOLUCAO' | 'AJUSTE' | 'INVENTARIO';
      quantity: number;
      unitCost?: number;
      originModule?: string;
      originId?: string;
      reason?: string;
      userId?: number;
      referenceKey?: string;
    }) => {
      const warehouse = p.warehouse || 'PRINCIPAL';

      if (p.referenceKey) {
        const existing = db
          .prepare('SELECT id FROM stock_movements WHERE reference_key = ?')
          .get(p.referenceKey) as { id: number } | undefined;
        if (existing) {
          return { movementId: existing.id, deduplicated: true };
        }
      }

      const delta =
        p.type === 'SAIDA' ? -Math.abs(p.quantity) : p.type === 'ENTRADA' || p.type === 'DEVOLUCAO' ? Math.abs(p.quantity) : p.quantity;

      db.prepare(
        `INSERT INTO stock_balances (company_id, branch_id, warehouse, item_id, quantity, updated_at)
         VALUES (?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(company_id, branch_id, warehouse, item_id)
         DO UPDATE SET quantity = quantity + excluded.quantity, updated_at = datetime('now')`
      ).run(p.companyId, p.branchId, warehouse, p.itemId, delta);

      const info = db
        .prepare(
          `INSERT INTO stock_movements (
             company_id, branch_id, warehouse, item_id, type, quantity, unit_cost,
             origin_module, origin_id, reason, user_id, reference_key
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          p.companyId,
          p.branchId,
          warehouse,
          p.itemId,
          p.type,
          Math.abs(p.quantity),
          p.unitCost ?? 0,
          p.originModule ?? null,
          p.originId ?? null,
          p.reason ?? null,
          p.userId ?? null,
          p.referenceKey ?? null
        );

      return { movementId: Number(info.lastInsertRowid), deduplicated: false };
    });

    bus.register('estoque.consultarSaldo', ({ companyId, branchId, itemId, warehouse = 'PRINCIPAL' }: any) => {
      const row = db
        .prepare(
          'SELECT quantity FROM stock_balances WHERE company_id = ? AND branch_id = ? AND warehouse = ? AND item_id = ?'
        )
        .get(companyId, branchId, warehouse, itemId) as { quantity: number } | undefined;
      return row?.quantity ?? 0;
    });
  },
  createRouter({ db, bus }: ModuleContext): Router {
    const router = Router();
    router.use(authMiddleware(db));
    router.use(requireModule(db, 'estoque'));

    router.get('/saldos', requirePermission(db, 'estoque.consultar'), (req, res) => {
      const rows = db
        .prepare(
          `SELECT sb.*, ci.sku, ci.nome, ci.unidade
           FROM stock_balances sb
           JOIN catalog_items ci ON ci.id = sb.item_id
           WHERE sb.company_id = ? AND sb.branch_id = ?
           ORDER BY ci.nome`
        )
        .all(req.auth!.companyId, req.auth!.branchId);
      res.json(rows);
    });

    router.get('/movimentacoes', requirePermission(db, 'estoque.consultar'), (req, res) => {
      const rows = db
        .prepare(
          `SELECT sm.*, ci.sku, ci.nome
           FROM stock_movements sm
           JOIN catalog_items ci ON ci.id = sm.item_id
           WHERE sm.company_id = ? AND sm.branch_id = ?
           ORDER BY sm.id DESC LIMIT 100`
        )
        .all(req.auth!.companyId, req.auth!.branchId);
      res.json(rows);
    });

    router.post('/ajustes', requirePermission(db, 'estoque.movimentar'), (req, res) => {
      const { itemId, type, quantity, reason, warehouse } = req.body || {};
      if (!itemId || !type || quantity == null || !reason) {
        res.status(400).json({ error: 'Item, tipo, quantidade e justificativa são obrigatórios.' });
        return;
      }
      const result = withTransaction(db, () =>
        bus.call('estoque.movimentar', {
          companyId: req.auth!.companyId,
          branchId: req.auth!.branchId,
          warehouse: warehouse || 'PRINCIPAL',
          itemId: Number(itemId),
          type,
          quantity: Number(quantity),
          originModule: 'estoque',
          reason,
          userId: req.auth!.userId,
        })
      );
      res.status(201).json(result);
    });

    return router;
  },
};
