import { Router } from 'express';
import { ErpModule, ModuleContext } from '../../core/module-registry';
import { authMiddleware, requireModule, requirePermission } from '../../core/auth';

export const tributacaoModule: ErpModule = {
  id: 'tributacao',
  name: 'Tributação',
  version: '1.0.0',
  description: 'Regras tributárias por empresa, regime, UF, município, NCM/CEST, CFOP, CST/CSOSN, IBS, CBS e Imposto Seletivo.',
  dependencies: ['admin'],
  permissions: [
    { code: 'tributacao.consultar', description: 'Consultar regras e tabelas tributárias' },
    { code: 'tributacao.aprovar', description: 'Criar e aprovar regras tributárias' },
  ],
  menuEntries: [
    { id: 'tributacao', label: 'Tributação', path: '/tributacao', icon: 'Scale', order: 50 },
  ],
  migrations: [
    {
      id: '001_tax_rules',
      sql: `
        CREATE TABLE IF NOT EXISTS tax_rules (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          company_id INTEGER NOT NULL,
          version INTEGER NOT NULL DEFAULT 1,
          regime TEXT NOT NULL DEFAULT 'SIMPLES_NACIONAL',
          operation_type TEXT NOT NULL DEFAULT 'VENDA_MERCADORIA',
          uf_origin TEXT NOT NULL DEFAULT 'SP',
          uf_dest TEXT NOT NULL DEFAULT 'SP',
          cfop TEXT NOT NULL DEFAULT '5102',
          cst_csosn TEXT NOT NULL DEFAULT '102',
          ncm TEXT,
          aliquota_icms REAL NOT NULL DEFAULT 0,
          aliquota_pis REAL NOT NULL DEFAULT 0,
          aliquota_cofins REAL NOT NULL DEFAULT 0,
          aliquota_iss REAL NOT NULL DEFAULT 0,
          aliquota_ibs REAL NOT NULL DEFAULT 0,
          aliquota_cbs REAL NOT NULL DEFAULT 0,
          aliquota_is REAL NOT NULL DEFAULT 0,
          valid_from TEXT NOT NULL DEFAULT '2026-01-01',
          status TEXT NOT NULL DEFAULT 'APROVADA' CHECK (status IN ('RASCUNHO', 'APROVADA', 'INATIVA')),
          approved_by INTEGER,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
      `,
    },
  ],
  registerOperations({ db, bus }: ModuleContext) {
    bus.register('tributacao.calcular', (p: {
      companyId: number;
      regime?: string;
      operationType?: string;
      ufOrigin?: string;
      ufDest?: string;
      amount: number;
    }) => {
      const rule = db
        .prepare(
          `SELECT * FROM tax_rules
           WHERE company_id = ? AND status = 'APROVADA' AND operation_type = ?
           ORDER BY version DESC, id DESC LIMIT 1`
        )
        .get(p.companyId, p.operationType || 'VENDA_MERCADORIA') as any;

      const amt = Number(p.amount || 0);
      if (!rule) {
        return {
          cfop: p.operationType === 'VENDA_SERVICO' ? '5933' : '5102',
          cstCsosn: '102',
          icms: 0,
          pis: 0,
          cofins: 0,
          iss: 0,
          ibs: 0,
          cbs: 0,
          impostoSeletivo: 0,
        };
      }

      return {
        ruleId: rule.id,
        version: rule.version,
        cfop: rule.cfop,
        cstCsosn: rule.cst_csosn,
        icms: Number(((amt * rule.aliquota_icms) / 100).toFixed(2)),
        pis: Number(((amt * rule.aliquota_pis) / 100).toFixed(2)),
        cofins: Number(((amt * rule.aliquota_cofins) / 100).toFixed(2)),
        iss: Number(((amt * rule.aliquota_iss) / 100).toFixed(2)),
        ibs: Number(((amt * rule.aliquota_ibs) / 100).toFixed(2)),
        cbs: Number(((amt * rule.aliquota_cbs) / 100).toFixed(2)),
        impostoSeletivo: Number(((amt * rule.aliquota_is) / 100).toFixed(2)),
      };
    });
  },
  createRouter({ db }: ModuleContext): Router {
    const router = Router();
    router.use(authMiddleware(db));
    router.use(requireModule(db, 'tributacao'));

    router.get('/regras', requirePermission(db, 'tributacao.consultar'), (req, res) => {
      const rows = db
        .prepare('SELECT * FROM tax_rules WHERE company_id = ? ORDER BY id DESC')
        .all(req.auth!.companyId);
      res.json(rows);
    });

    router.post('/regras', requirePermission(db, 'tributacao.aprovar'), (req, res) => {
      const d = req.body || {};
      const info = db
        .prepare(
          `INSERT INTO tax_rules (
             company_id, regime, operation_type, uf_origin, uf_dest, cfop, cst_csosn, ncm,
             aliquota_icms, aliquota_pis, aliquota_cofins, aliquota_iss, aliquota_ibs, aliquota_cbs, aliquota_is,
             status, approved_by
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          req.auth!.companyId,
          d.regime || 'SIMPLES_NACIONAL',
          d.operation_type || 'VENDA_MERCADORIA',
          d.uf_origin || 'SP',
          d.uf_dest || 'SP',
          d.cfop || '5102',
          d.cst_csosn || '102',
          d.ncm ?? null,
          Number(d.aliquota_icms || 0),
          Number(d.aliquota_pis || 0),
          Number(d.aliquota_cofins || 0),
          Number(d.aliquota_iss || 0),
          Number(d.aliquota_ibs || 0),
          Number(d.aliquota_cbs || 0),
          Number(d.aliquota_is || 0),
          d.status || 'APROVADA',
          req.auth!.userId
        );
      res.status(201).json({ id: Number(info.lastInsertRowid) });
    });

    return router;
  },
};
