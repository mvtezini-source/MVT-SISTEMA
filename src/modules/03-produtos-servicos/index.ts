import { Router } from 'express';
import { ErpModule, ModuleContext } from '../../core/module-registry';
import { authMiddleware, requireModule, requirePermission } from '../../core/auth';

export const produtosServicosModule: ErpModule = {
  id: 'produtos-servicos',
  name: 'Produtos e Serviços',
  version: '1.0.0',
  description: 'Cadastro de mercadorias (SKU, EAN, NCM, CEST, origem) e serviços (LC 116, NBS, CNAE, código municipal).',
  dependencies: ['admin'],
  permissions: [
    { code: 'catalogo.consultar', description: 'Consultar produtos e serviços' },
    { code: 'catalogo.gerenciar', description: 'Criar e editar produtos e serviços' },
  ],
  menuEntries: [
    { id: 'catalogo', label: 'Produtos e Serviços', path: '/catalogo', icon: 'Package', order: 25 },
  ],
  migrations: [
    {
      id: '001_catalog_items',
      sql: `
        CREATE TABLE IF NOT EXISTS catalog_items (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          company_id INTEGER NOT NULL,
          tipo TEXT NOT NULL CHECK (tipo IN ('PRODUTO', 'SERVICO')),
          sku TEXT NOT NULL,
          codigo_barras TEXT,
          nome TEXT NOT NULL,
          unidade TEXT NOT NULL DEFAULT 'UN',
          custo REAL NOT NULL DEFAULT 0,
          preco REAL NOT NULL DEFAULT 0,
          categoria TEXT,
          ncm TEXT,
          cest TEXT,
          origem TEXT DEFAULT '0',
          codigo_lc116 TEXT,
          codigo_nbs TEXT,
          cnae TEXT,
          codigo_tributacao_municipio TEXT,
          aliquota_iss REAL DEFAULT 0,
          active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE(company_id, sku)
        );
      `,
    },
  ],
  registerOperations({ db, bus }: ModuleContext) {
    bus.register('catalogo.buscarItem', ({ companyId, id, sku, barcode }: any) => {
      if (id) return db.prepare('SELECT * FROM catalog_items WHERE company_id = ? AND id = ?').get(companyId, id);
      if (sku) return db.prepare('SELECT * FROM catalog_items WHERE company_id = ? AND sku = ?').get(companyId, sku);
      if (barcode)
        return db
          .prepare('SELECT * FROM catalog_items WHERE company_id = ? AND codigo_barras = ?')
          .get(companyId, barcode);
      return null;
    });

    bus.register('catalogo.criarOuAtualizar', (data: any) => {
      const existing = db
        .prepare('SELECT id FROM catalog_items WHERE company_id = ? AND sku = ?')
        .get(data.companyId, data.sku) as { id: number } | undefined;

      if (existing) {
        db.prepare(
          `UPDATE catalog_items SET
             nome = COALESCE(?, nome),
             preco = COALESCE(?, preco),
             custo = COALESCE(?, custo),
             ncm = COALESCE(?, ncm),
             codigo_barras = COALESCE(?, codigo_barras)
           WHERE id = ?`
        ).run(data.nome, data.preco ?? null, data.custo ?? null, data.ncm ?? null, data.codigoBarras ?? null, existing.id);
        return { id: existing.id, action: 'updated' };
      }

      const info = db
        .prepare(
          `INSERT INTO catalog_items (
             company_id, tipo, sku, codigo_barras, nome, unidade, custo, preco,
             categoria, ncm, cest, origem, codigo_lc116, codigo_nbs, cnae, codigo_tributacao_municipio, aliquota_iss
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          data.companyId,
          data.tipo || 'PRODUTO',
          data.sku,
          data.codigoBarras ?? null,
          data.nome,
          data.unidade || 'UN',
          Number(data.custo || 0),
          Number(data.preco || 0),
          data.categoria ?? null,
          data.ncm ?? null,
          data.cest ?? null,
          data.origem ?? '0',
          data.codigoLc116 ?? null,
          data.codigoNbs ?? null,
          data.cnae ?? null,
          data.codigoTributacaoMunicipio ?? null,
          Number(data.aliquotaIss || 0)
        );
      return { id: Number(info.lastInsertRowid), action: 'created' };
    });
  },
  createRouter({ db }: ModuleContext): Router {
    const router = Router();
    router.use(authMiddleware(db));
    router.use(requireModule(db, 'produtos-servicos'));

    router.get('/', requirePermission(db, 'catalogo.consultar'), (req, res) => {
      const { tipo, q, barcode } = req.query;
      let sql = 'SELECT * FROM catalog_items WHERE company_id = ?';
      const params: any[] = [req.auth!.companyId];
      if (tipo) {
        sql += ' AND tipo = ?';
        params.push(tipo);
      }
      if (barcode) {
        sql += ' AND codigo_barras = ?';
        params.push(barcode);
      }
      if (q) {
        sql += ' AND (nome LIKE ? OR sku LIKE ? OR codigo_barras LIKE ?)';
        params.push(`%${q}%`, `%${q}%`, `%${q}%`);
      }
      sql += ' ORDER BY id DESC';
      res.json(db.prepare(sql).all(...params));
    });

    router.post('/', requirePermission(db, 'catalogo.gerenciar'), (req, res) => {
      const d = req.body || {};
      if (!d.sku || !d.nome || !d.tipo) {
        res.status(400).json({ error: 'Tipo (PRODUTO/SERVICO), SKU e nome são obrigatórios.' });
        return;
      }
      const info = db
        .prepare(
          `INSERT INTO catalog_items (
             company_id, tipo, sku, codigo_barras, nome, unidade, custo, preco,
             categoria, ncm, cest, origem, codigo_lc116, codigo_nbs, cnae, codigo_tributacao_municipio, aliquota_iss
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          req.auth!.companyId,
          d.tipo,
          d.sku,
          d.codigo_barras ?? null,
          d.nome,
          d.unidade || 'UN',
          Number(d.custo || 0),
          Number(d.preco || 0),
          d.categoria ?? null,
          d.ncm ?? null,
          d.cest ?? null,
          d.origem ?? '0',
          d.codigo_lc116 ?? null,
          d.codigo_nbs ?? null,
          d.cnae ?? null,
          d.codigo_tributacao_municipio ?? null,
          Number(d.aliquota_iss || 0)
        );
      res.status(201).json({ id: Number(info.lastInsertRowid) });
    });

    return router;
  },
};
