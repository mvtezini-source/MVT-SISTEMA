import { Router } from 'express';
import * as XLSX from 'xlsx';
import { ErpModule, ModuleContext } from '../../core/module-registry';
import { authMiddleware, requireModule, requirePermission } from '../../core/auth';
import { withTransaction } from '../../core/db';

export function parseBrNumber(val: unknown): number {
  if (typeof val === 'number') return val;
  if (val == null) return 0;
  const s = String(val).trim().replace(/\./g, '').replace(',', '.').replace(/[^\d.-]/g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

export function parseBrDate(val: unknown): string {
  if (!val) return new Date().toISOString().slice(0, 10);
  const s = String(val).trim();
  const brMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (brMatch) return `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`;
  return s.slice(0, 10);
}

export const importacaoModule: ErpModule = {
  id: 'importacao',
  name: 'Importação e Migração',
  version: '1.0.0',
  description: 'Importação de clientes, fornecedores, produtos, serviços, estoque, financeiro e impostos via CSV/XLSX.',
  dependencies: ['admin'],
  permissions: [
    { code: 'importacao.executar', description: 'Importar arquivos e migrar dados' },
    { code: 'importacao.consultar', description: 'Consultar lotes e conferências de importação' },
  ],
  menuEntries: [
    { id: 'importacao', label: 'Importação e Migração', path: '/importacao', icon: 'Upload', order: 70 },
    { id: 'acao-importar', label: 'Importar dados', path: '/importacao', icon: 'FileUp', order: 5, quickAction: true },
  ],
  migrations: [
    {
      id: '001_import_batches',
      sql: `
        CREATE TABLE IF NOT EXISTS import_batches (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          company_id INTEGER NOT NULL,
          branch_id INTEGER NOT NULL,
          user_id INTEGER NOT NULL,
          entity_type TEXT NOT NULL,
          file_name TEXT NOT NULL,
          mode TEXT NOT NULL DEFAULT 'HISTORICO',
          total_rows INTEGER NOT NULL DEFAULT 0,
          created_count INTEGER NOT NULL DEFAULT 0,
          updated_count INTEGER NOT NULL DEFAULT 0,
          ignored_count INTEGER NOT NULL DEFAULT 0,
          error_count INTEGER NOT NULL DEFAULT 0,
          errors_json TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
      `,
    },
  ],
  createRouter({ db, bus }: ModuleContext): Router {
    const router = Router();
    router.use(authMiddleware(db));
    router.use(requireModule(db, 'importacao'));

    router.get('/lotes', requirePermission(db, 'importacao.consultar'), (req, res) => {
      const rows = db
        .prepare('SELECT * FROM import_batches WHERE company_id = ? ORDER BY id DESC LIMIT 50')
        .all(req.auth!.companyId);
      res.json(rows);
    });

    router.get('/conferencia', requirePermission(db, 'importacao.consultar'), (req, res) => {
      const companyId = req.auth!.companyId;
      const branchId = req.auth!.branchId;
      const partnersCount = (db.prepare('SELECT COUNT(*) as c FROM partners WHERE company_id = ?').get(companyId) as any)?.c ?? 0;
      const itemsCount = (db.prepare('SELECT COUNT(*) as c FROM catalog_items WHERE company_id = ?').get(companyId) as any)?.c ?? 0;
      const receber = db
        .prepare("SELECT COALESCE(SUM(open_balance), 0) as total FROM financial_titles WHERE company_id = ? AND branch_id = ? AND type = 'RECEBER' AND status != 'ESTORNADO'")
        .get(companyId, branchId) as any;
      const pagar = db
        .prepare("SELECT COALESCE(SUM(open_balance), 0) as total FROM financial_titles WHERE company_id = ? AND branch_id = ? AND type = 'PAGAR' AND status != 'ESTORNADO'")
        .get(companyId, branchId) as any;

      res.json({
        branchId,
        partnersCount,
        itemsCount,
        totalAReceberAberto: Number((receber?.total ?? 0).toFixed(2)),
        totalAPagarAberto: Number((pagar?.total ?? 0).toFixed(2)),
      });
    });

    router.post('/preview', requirePermission(db, 'importacao.executar'), (req, res) => {
      const { base64File, rows } = req.body || {};
      let parsedRows: any[] = Array.isArray(rows) ? rows : [];
      if (base64File) {
        const buf = Buffer.from(base64File, 'base64');
        const wb = XLSX.read(buf, { type: 'buffer' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        parsedRows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
      }
      const columns = parsedRows.length > 0 ? Object.keys(parsedRows[0]) : [];
      res.json({
        totalRows: parsedRows.length,
        columns,
        sample: parsedRows.slice(0, 5),
      });
    });

    router.post('/executar', requirePermission(db, 'importacao.executar'), (req, res) => {
      const { entityType, fileName = 'importacao.csv', mode = 'HISTORICO', rows = [], mapping = {} } = req.body || {};
      if (!entityType || !Array.isArray(rows)) {
        res.status(400).json({ error: 'Tipo de entidade e linhas são obrigatórios.' });
        return;
      }

      const companyId = req.auth!.companyId;
      const branchId = req.auth!.branchId;
      let createdCount = 0;
      let updatedCount = 0;
      let ignoredCount = 0;
      const errors: { row: number; field: string; message: string }[] = [];

      const getVal = (r: any, targetField: string) => {
        const mappedCol = mapping[targetField] || targetField;
        return r[mappedCol];
      };

      const batchId = withTransaction(db, () => {
        rows.forEach((rawRow: any, idx: number) => {
          const rowNum = idx + 1;
          try {
            if (entityType === 'CLIENTES' || entityType === 'FORNECEDORES') {
              const cpfCnpj = String(getVal(rawRow, 'cpf_cnpj') || '').trim();
              const nomeRazao = String(getVal(rawRow, 'nome_razao') || '').trim();
              if (!cpfCnpj || !nomeRazao) {
                errors.push({ row: rowNum, field: 'cpf_cnpj/nome_razao', message: 'CPF/CNPJ e Nome são obrigatórios.' });
                return;
              }
              const r = bus.call('parceiros.criarOuAtualizar', {
                companyId,
                cpfCnpj,
                nomeRazao,
                externalCode: getVal(rawRow, 'external_code') ? String(getVal(rawRow, 'external_code')) : undefined,
                isCliente: entityType === 'CLIENTES',
                isFornecedor: entityType === 'FORNECEDORES',
                email: getVal(rawRow, 'email'),
                telefone: getVal(rawRow, 'telefone'),
              }) as any;
              if (r.action === 'created') createdCount++;
              else updatedCount++;
            } else if (entityType === 'PRODUTOS' || entityType === 'SERVICOS') {
              const sku = String(getVal(rawRow, 'sku') || '').trim();
              const nome = String(getVal(rawRow, 'nome') || '').trim();
              if (!sku || !nome) {
                errors.push({ row: rowNum, field: 'sku/nome', message: 'SKU e Nome são obrigatórios.' });
                return;
              }
              const r = bus.call('catalogo.criarOuAtualizar', {
                companyId,
                tipo: entityType === 'SERVICOS' ? 'SERVICO' : 'PRODUTO',
                sku,
                nome,
                codigoBarras: getVal(rawRow, 'codigo_barras') ? String(getVal(rawRow, 'codigo_barras')) : undefined,
                preco: parseBrNumber(getVal(rawRow, 'preco')),
                custo: parseBrNumber(getVal(rawRow, 'custo')),
                ncm: getVal(rawRow, 'ncm') ? String(getVal(rawRow, 'ncm')) : undefined,
              }) as any;
              if (r.action === 'created') createdCount++;
              else updatedCount++;
            } else if (entityType === 'FINANCEIRO') {
              const externalCode = String(getVal(rawRow, 'external_code') || `ROW-${rowNum}`).trim();
              const type = String(getVal(rawRow, 'type') || 'RECEBER').toUpperCase() as 'PAGAR' | 'RECEBER';
              const originalAmount = parseBrNumber(getVal(rawRow, 'original_amount'));
              const paidAmount = parseBrNumber(getVal(rawRow, 'paid_amount'));
              const dueDate = parseBrDate(getVal(rawRow, 'due_date'));
              const description = String(getVal(rawRow, 'description') || `Título importado ${externalCode}`);

              if (originalAmount <= 0) {
                errors.push({ row: rowNum, field: 'original_amount', message: 'Valor original deve ser maior que zero.' });
                return;
              }

              const refKey = `IMP-FIN-${companyId}-${branchId}-${externalCode}`;
              const tRes = bus.call('financeiro.gerarTitulo', {
                companyId,
                branchId,
                type,
                originModule: 'importacao',
                originId: externalCode,
                externalCode,
                description,
                originalAmount,
                paidAmount: mode === 'SALDO_ABERTURA' ? 0 : 0,
                dueDate,
                referenceKey: refKey,
              }) as any;

              if (tRes.deduplicated) {
                ignoredCount++;
              } else {
                createdCount++;
                if (paidAmount > 0 && mode === 'HISTORICO') {
                  bus.call('financeiro.baixarTitulo', {
                    companyId,
                    branchId,
                    titleId: tRes.titleId,
                    amount: paidAmount,
                    settlementDate: parseBrDate(getVal(rawRow, 'settlement_date')),
                    userId: req.auth!.userId,
                    referenceKey: `${refKey}-BAIXA-INICIAL`,
                    skipCashRegister: true,
                  });
                }
              }
            }
          } catch (e: any) {
            errors.push({ row: rowNum, field: 'geral', message: e.message });
          }
        });

        const info = db
          .prepare(
            `INSERT INTO import_batches (
               company_id, branch_id, user_id, entity_type, file_name, mode,
               total_rows, created_count, updated_count, ignored_count, error_count, errors_json
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            companyId,
            branchId,
            req.auth!.userId,
            entityType,
            fileName,
            mode,
            rows.length,
            createdCount,
            updatedCount,
            ignoredCount,
            errors.length,
            JSON.stringify(errors)
          );
        return Number(info.lastInsertRowid);
      });

      res.status(201).json({
        batchId,
        totalRows: rows.length,
        createdCount,
        updatedCount,
        ignoredCount,
        errorCount: errors.length,
        errors,
      });
    });

    return router;
  },
};
