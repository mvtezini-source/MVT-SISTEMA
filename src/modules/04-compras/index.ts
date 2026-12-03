import { Router } from 'express';
import { XMLParser } from 'fast-xml-parser';
import { ErpModule, ModuleContext } from '../../core/module-registry';
import { authMiddleware, requireModule, requirePermission } from '../../core/auth';
import { withTransaction } from '../../core/db';

export const comprasModule: ErpModule = {
  id: 'compras',
  name: 'Compras e Entradas',
  version: '1.0.0',
  description: 'Pedidos de compra, recebimento, importação de XML de NF-e de entrada, associação SKU e contas a pagar.',
  dependencies: ['admin', 'clientes-fornecedores', 'produtos-servicos', 'estoque', 'financeiro'],
  permissions: [
    { code: 'compras.consultar', description: 'Consultar pedidos e entradas de compra' },
    { code: 'compras.gerenciar', description: 'Registrar compras e importar XML de NF-e' },
  ],
  menuEntries: [
    { id: 'compras', label: 'Compras e Entradas', path: '/compras', icon: 'Truck', order: 28 },
  ],
  migrations: [
    {
      id: '001_purchases',
      sql: `
        CREATE TABLE IF NOT EXISTS purchase_entries (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          company_id INTEGER NOT NULL,
          branch_id INTEGER NOT NULL,
          supplier_id INTEGER,
          access_key TEXT,
          total_amount REAL NOT NULL,
          status TEXT NOT NULL DEFAULT 'RECEBIDA',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE(company_id, access_key)
        );
      `,
    },
  ],
  createRouter({ db, bus }: ModuleContext): Router {
    const router = Router();
    router.use(authMiddleware(db));
    router.use(requireModule(db, 'compras'));

    router.get('/', requirePermission(db, 'compras.consultar'), (req, res) => {
      const rows = db
        .prepare('SELECT * FROM purchase_entries WHERE company_id = ? AND branch_id = ? ORDER BY id DESC LIMIT 100')
        .all(req.auth!.companyId, req.auth!.branchId);
      res.json(rows);
    });

    router.post('/xml-import', requirePermission(db, 'compras.gerenciar'), (req, res) => {
      const { xmlContent, itemsMapping = [] } = req.body || {};
      if (!xmlContent) {
        res.status(400).json({ error: 'Conteúdo XML da NF-e é obrigatório.' });
        return;
      }

      const parser = new XMLParser({ ignoreAttributes: false });
      const parsed = parser.parse(xmlContent);
      const infNFe = parsed?.nfeProc?.NFe?.infNFe || parsed?.NFe?.infNFe;
      const accessKey = infNFe?.['@_Id']?.replace('NFe', '') || `XML-${Date.now()}`;
      const totalAmount = Number(infNFe?.total?.ICMSTot?.vNF || req.body.totalAmount || 0);

      const existing = db
        .prepare('SELECT id FROM purchase_entries WHERE company_id = ? AND access_key = ?')
        .get(req.auth!.companyId, accessKey);
      if (existing) {
        res.status(409).json({ error: 'Chave de acesso já processada anteriormente.', accessKey });
        return;
      }

      const entryId = withTransaction(db, () => {
        const info = db
          .prepare('INSERT INTO purchase_entries (company_id, branch_id, access_key, total_amount) VALUES (?, ?, ?, ?)')
          .run(req.auth!.companyId, req.auth!.branchId, accessKey, totalAmount);
        const eid = Number(info.lastInsertRowid);

        for (const m of itemsMapping) {
          bus.call('estoque.movimentar', {
            companyId: req.auth!.companyId,
            branchId: req.auth!.branchId,
            itemId: Number(m.itemId),
            type: 'ENTRADA',
            quantity: Number(m.quantity),
            unitCost: Number(m.unitCost || 0),
            originModule: 'compras',
            originId: String(eid),
            reason: `Entrada NF-e ${accessKey}`,
            userId: req.auth!.userId,
          });
        }

        if (totalAmount > 0) {
          bus.call('financeiro.gerarTitulo', {
            companyId: req.auth!.companyId,
            branchId: req.auth!.branchId,
            type: 'PAGAR',
            originModule: 'compras',
            originId: String(eid),
            description: `Compra NF-e ${accessKey}`,
            originalAmount: totalAmount,
            dueDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
          });
        }
        return eid;
      });

      res.status(201).json({ entryId, accessKey, totalAmount });
    });

    return router;
  },
};
