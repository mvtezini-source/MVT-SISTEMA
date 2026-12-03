import { Router } from 'express';
import { ErpModule, ModuleContext } from '../../core/module-registry';
import { authMiddleware, logAudit, requireModule, requirePermission } from '../../core/auth';
import { withTransaction } from '../../core/db';

export const financeiroModule: ErpModule = {
  id: 'financeiro',
  name: 'Financeiro',
  version: '1.0.0',
  description: 'Contas a pagar e a receber, parcelas, baixas totais e parciais, juros, multas, descontos, estornos e centros de custo.',
  dependencies: ['admin'],
  permissions: [
    { code: 'financeiro.consultar', description: 'Consultar títulos e saldos financeiros' },
    { code: 'financeiro.gerenciar', description: 'Criar títulos, realizar baixas e estornos' },
  ],
  menuEntries: [
    { id: 'financeiro', label: 'Financeiro', path: '/financeiro', icon: 'Wallet', order: 40 },
    { id: 'acao-receber', label: 'Receber', path: '/financeiro?tipo=RECEBER', icon: 'ArrowDownCircle', order: 2, quickAction: true },
    { id: 'acao-pagar', label: 'Pagar', path: '/financeiro?tipo=PAGAR', icon: 'ArrowUpCircle', order: 3, quickAction: true },
  ],
  migrations: [
    {
      id: '001_financial',
      sql: `
        CREATE TABLE IF NOT EXISTS financial_titles (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          company_id INTEGER NOT NULL,
          branch_id INTEGER NOT NULL,
          type TEXT NOT NULL CHECK (type IN ('PAGAR', 'RECEBER')),
          partner_id INTEGER,
          origin_module TEXT NOT NULL,
          origin_id TEXT,
          installment_number INTEGER NOT NULL DEFAULT 1,
          total_installments INTEGER NOT NULL DEFAULT 1,
          description TEXT NOT NULL,
          categoria TEXT DEFAULT 'OPERACIONAL',
          centro_custo TEXT DEFAULT 'GERAL',
          external_code TEXT,
          original_amount REAL NOT NULL,
          paid_amount REAL NOT NULL DEFAULT 0,
          open_balance REAL NOT NULL,
          due_date TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'ABERTO' CHECK (status IN ('ABERTO', 'PARCIAL', 'QUITADO', 'ESTORNADO')),
          reference_key TEXT UNIQUE,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS financial_settlements (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          company_id INTEGER NOT NULL,
          branch_id INTEGER NOT NULL,
          title_id INTEGER NOT NULL REFERENCES financial_titles(id),
          amount REAL NOT NULL,
          interest REAL NOT NULL DEFAULT 0,
          fine REAL NOT NULL DEFAULT 0,
          discount REAL NOT NULL DEFAULT 0,
          payment_method TEXT NOT NULL DEFAULT 'DINHEIRO',
          settlement_date TEXT NOT NULL,
          is_reversal INTEGER NOT NULL DEFAULT 0,
          reason TEXT,
          user_id INTEGER,
          reference_key TEXT UNIQUE,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
      `,
    },
  ],
  registerOperations({ db, bus }: ModuleContext) {
    bus.register('financeiro.gerarTitulo', (p: {
      companyId: number;
      branchId: number;
      type: 'PAGAR' | 'RECEBER';
      partnerId?: number | null;
      originModule: string;
      originId?: string;
      installmentNumber?: number;
      totalInstallments?: number;
      description: string;
      categoria?: string;
      centroCusto?: string;
      externalCode?: string;
      originalAmount: number;
      paidAmount?: number;
      dueDate: string;
      referenceKey?: string;
    }) => {
      if (p.referenceKey) {
        const existing = db
          .prepare('SELECT id, open_balance, status FROM financial_titles WHERE reference_key = ?')
          .get(p.referenceKey) as any;
        if (existing) {
          return { titleId: existing.id, openBalance: existing.open_balance, status: existing.status, deduplicated: true };
        }
      }

      const paid = Number(p.paidAmount || 0);
      const orig = Number(p.originalAmount);
      const open = Math.max(0, Number((orig - paid).toFixed(2)));
      const status = open === 0 ? 'QUITADO' : paid > 0 ? 'PARCIAL' : 'ABERTO';

      const info = db
        .prepare(
          `INSERT INTO financial_titles (
             company_id, branch_id, type, partner_id, origin_module, origin_id,
             installment_number, total_installments, description, categoria, centro_custo,
             external_code, original_amount, paid_amount, open_balance, due_date, status, reference_key
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          p.companyId,
          p.branchId,
          p.type,
          p.partnerId ?? null,
          p.originModule,
          p.originId ?? null,
          p.installmentNumber ?? 1,
          p.totalInstallments ?? 1,
          p.description,
          p.categoria || 'OPERACIONAL',
          p.centroCusto || 'GERAL',
          p.externalCode ?? null,
          orig,
          paid,
          open,
          p.dueDate,
          status,
          p.referenceKey ?? null
        );

      return { titleId: Number(info.lastInsertRowid), openBalance: open, status, deduplicated: false };
    });

    bus.register('financeiro.baixarTitulo', (p: {
      companyId: number;
      branchId: number;
      titleId: number;
      amount: number;
      interest?: number;
      fine?: number;
      discount?: number;
      paymentMethod?: string;
      settlementDate?: string;
      userId?: number;
      referenceKey?: string;
      skipCashRegister?: boolean;
    }) => {
      if (p.referenceKey) {
        const existing = db
          .prepare('SELECT id FROM financial_settlements WHERE reference_key = ?')
          .get(p.referenceKey) as { id: number } | undefined;
        if (existing) {
          const t = db.prepare('SELECT * FROM financial_titles WHERE id = ?').get(p.titleId) as any;
          return { settlementId: existing.id, openBalance: t.open_balance, status: t.status, deduplicated: true };
        }
      }

      const title = db
        .prepare('SELECT * FROM financial_titles WHERE id = ? AND company_id = ?')
        .get(p.titleId, p.companyId) as any;

      if (!title) throw new Error('Título financeiro não encontrado.');
      if (title.status === 'ESTORNADO') throw new Error('Título estornado não pode ser baixado.');

      const principalPaid = Number(p.amount);
      const newPaid = Number((title.paid_amount + principalPaid).toFixed(2));
      const newOpen = Math.max(0, Number((title.original_amount - newPaid).toFixed(2)));
      const newStatus = newOpen === 0 ? 'QUITADO' : 'PARCIAL';

      const sDate = p.settlementDate || new Date().toISOString().slice(0, 10);
      const info = db
        .prepare(
          `INSERT INTO financial_settlements (
             company_id, branch_id, title_id, amount, interest, fine, discount,
             payment_method, settlement_date, user_id, reference_key
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          p.companyId,
          p.branchId,
          p.titleId,
          principalPaid,
          p.interest ?? 0,
          p.fine ?? 0,
          p.discount ?? 0,
          p.paymentMethod || 'DINHEIRO',
          sDate,
          p.userId ?? null,
          p.referenceKey ?? null
        );

      db.prepare('UPDATE financial_titles SET paid_amount = ?, open_balance = ?, status = ? WHERE id = ?').run(
        newPaid,
        newOpen,
        newStatus,
        p.titleId
      );

      const netCash = Number((principalPaid + (p.interest ?? 0) + (p.fine ?? 0) - (p.discount ?? 0)).toFixed(2));
      if (!p.skipCashRegister && bus.has('caixa.registrarMovimento')) {
        bus.call('caixa.registrarMovimento', {
          companyId: p.companyId,
          branchId: p.branchId,
          type: title.type === 'RECEBER' ? 'ENTRADA' : 'SAIDA',
          amount: netCash,
          paymentMethod: p.paymentMethod || 'DINHEIRO',
          description: `Baixa título #${p.titleId}: ${title.description}`,
          originModule: 'financeiro',
          originId: String(p.titleId),
          userId: p.userId,
        });
      }

      return { settlementId: Number(info.lastInsertRowid), openBalance: newOpen, status: newStatus, deduplicated: false };
    });
  },
  createRouter({ db, bus }: ModuleContext): Router {
    const router = Router();
    router.use(authMiddleware(db));
    router.use(requireModule(db, 'financeiro'));

    router.get('/titulos', requirePermission(db, 'financeiro.consultar'), (req, res) => {
      const { type, status } = req.query;
      let sql = `
        SELECT ft.*, p.nome_razao as partner_name
        FROM financial_titles ft
        LEFT JOIN partners p ON p.id = ft.partner_id
        WHERE ft.company_id = ? AND ft.branch_id = ?
      `;
      const params: any[] = [req.auth!.companyId, req.auth!.branchId];
      if (type) {
        sql += ' AND ft.type = ?';
        params.push(type);
      }
      if (status) {
        sql += ' AND ft.status = ?';
        params.push(status);
      }
      sql += ' ORDER BY ft.due_date ASC, ft.id DESC';
      res.json(db.prepare(sql).all(...params));
    });

    router.get('/titulos/:id/baixas', requirePermission(db, 'financeiro.consultar'), (req, res) => {
      const rows = db
        .prepare('SELECT * FROM financial_settlements WHERE title_id = ? AND company_id = ? ORDER BY id DESC')
        .all(String(req.params.id), req.auth!.companyId);
      res.json(rows);
    });

    router.post('/titulos/:id/baixar', requirePermission(db, 'financeiro.gerenciar'), (req, res) => {
      const { amount, interest, fine, discount, paymentMethod, settlementDate } = req.body || {};
      if (!amount || Number(amount) <= 0) {
        res.status(400).json({ error: 'Valor da baixa deve ser maior que zero.' });
        return;
      }
      const result = withTransaction(db, () => {
        const resBaixa = bus.call('financeiro.baixarTitulo', {
          companyId: req.auth!.companyId,
          branchId: req.auth!.branchId,
          titleId: Number(req.params.id),
          amount: Number(amount),
          interest: Number(interest || 0),
          fine: Number(fine || 0),
          discount: Number(discount || 0),
          paymentMethod: paymentMethod || 'DINHEIRO',
          settlementDate,
          userId: req.auth!.userId,
        });
        logAudit(db, {
          companyId: req.auth!.companyId,
          branchId: req.auth!.branchId,
          userId: req.auth!.userId,
          moduleId: 'financeiro',
          action: 'BAIXAR_TITULO',
          entity: 'financial_title',
          entityId: String(req.params.id),
          details: { amount, paymentMethod },
        });
        return resBaixa;
      });
      res.json(result);
    });

    return router;
  },
};
