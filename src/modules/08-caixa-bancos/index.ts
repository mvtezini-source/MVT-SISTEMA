import { Router } from 'express';
import { ErpModule, ModuleContext } from '../../core/module-registry';
import { authMiddleware, requireModule, requirePermission } from '../../core/auth';
import { withTransaction } from '../../core/db';

export const caixaBancosModule: ErpModule = {
  id: 'caixa-bancos',
  name: 'Caixa, Bancos e Conciliação',
  version: '1.0.0',
  description: 'Abertura e fechamento de caixa, sangrias, suprimentos, contas bancárias, transferências próprias e conciliação OFX.',
  dependencies: ['admin'],
  permissions: [
    { code: 'caixa.consultar', description: 'Consultar caixas, bancos e extratos' },
    { code: 'caixa.gerenciar', description: 'Abrir/fechar caixa, registrar sangrias, suprimentos e transferências' },
  ],
  menuEntries: [
    { id: 'caixa-bancos', label: 'Caixa e Bancos', path: '/caixa-bancos', icon: 'Landmark', order: 45 },
  ],
  migrations: [
    {
      id: '001_cash_banks',
      sql: `
        CREATE TABLE IF NOT EXISTS cash_registers (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          company_id INTEGER NOT NULL,
          branch_id INTEGER NOT NULL,
          name TEXT NOT NULL DEFAULT 'Caixa Principal',
          status TEXT NOT NULL DEFAULT 'ABERTO' CHECK (status IN ('ABERTO', 'FECHADO')),
          opening_balance REAL NOT NULL DEFAULT 0,
          closing_balance REAL,
          opened_by INTEGER,
          closed_by INTEGER,
          opened_at TEXT NOT NULL DEFAULT (datetime('now')),
          closed_at TEXT
        );

        CREATE TABLE IF NOT EXISTS bank_accounts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          company_id INTEGER NOT NULL,
          branch_id INTEGER NOT NULL,
          bank_name TEXT NOT NULL,
          agency TEXT,
          account_number TEXT,
          balance REAL NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS cash_movements (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          company_id INTEGER NOT NULL,
          branch_id INTEGER NOT NULL,
          cash_register_id INTEGER,
          bank_account_id INTEGER,
          type TEXT NOT NULL CHECK (type IN ('ENTRADA', 'SAIDA', 'SANGRIA', 'SUPRIMENTO', 'TRANSFERENCIA')),
          amount REAL NOT NULL,
          payment_method TEXT NOT NULL DEFAULT 'DINHEIRO',
          description TEXT NOT NULL,
          origin_module TEXT,
          origin_id TEXT,
          is_internal_transfer INTEGER NOT NULL DEFAULT 0,
          user_id INTEGER,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
      `,
    },
  ],
  registerOperations({ db, bus }: ModuleContext) {
    bus.register('caixa.registrarMovimento', (p: {
      companyId: number;
      branchId: number;
      type: 'ENTRADA' | 'SAIDA' | 'SANGRIA' | 'SUPRIMENTO' | 'TRANSFERENCIA';
      amount: number;
      paymentMethod?: string;
      description: string;
      originModule?: string;
      originId?: string;
      isInternalTransfer?: boolean;
      userId?: number;
    }) => {
      const info = db
        .prepare(
          `INSERT INTO cash_movements (
             company_id, branch_id, type, amount, payment_method, description,
             origin_module, origin_id, is_internal_transfer, user_id
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          p.companyId,
          p.branchId,
          p.type,
          Number(p.amount),
          p.paymentMethod || 'DINHEIRO',
          p.description,
          p.originModule ?? null,
          p.originId ?? null,
          p.isInternalTransfer ? 1 : 0,
          p.userId ?? null
        );
      return { movementId: Number(info.lastInsertRowid) };
    });
  },
  createRouter({ db, bus }: ModuleContext): Router {
    const router = Router();
    router.use(authMiddleware(db));
    router.use(requireModule(db, 'caixa-bancos'));

    router.get('/movimentos', requirePermission(db, 'caixa.consultar'), (req, res) => {
      const rows = db
        .prepare('SELECT * FROM cash_movements WHERE company_id = ? AND branch_id = ? ORDER BY id DESC LIMIT 100')
        .all(req.auth!.companyId, req.auth!.branchId);
      res.json(rows);
    });

    router.get('/saldo', requirePermission(db, 'caixa.consultar'), (req, res) => {
      const row = db
        .prepare(
          `SELECT
             COALESCE(SUM(CASE WHEN type IN ('ENTRADA', 'SUPRIMENTO') THEN amount ELSE 0 END), 0) -
             COALESCE(SUM(CASE WHEN type IN ('SAIDA', 'SANGRIA') THEN amount ELSE 0 END), 0) as saldo_liquido
           FROM cash_movements
           WHERE company_id = ? AND branch_id = ? AND is_internal_transfer = 0`
        )
        .get(req.auth!.companyId, req.auth!.branchId) as { saldo_liquido: number };
      res.json({ saldoLiquido: Number(row.saldo_liquido.toFixed(2)) });
    });

    router.post('/transferencia-propria', requirePermission(db, 'caixa.gerenciar'), (req, res) => {
      const { amount, description } = req.body || {};
      if (!amount || Number(amount) <= 0) {
        res.status(400).json({ error: 'Valor da transferência deve ser positivo.' });
        return;
      }
      const result = withTransaction(db, () => {
        bus.call('caixa.registrarMovimento', {
          companyId: req.auth!.companyId,
          branchId: req.auth!.branchId,
          type: 'TRANSFERENCIA',
          amount: Number(amount),
          description: description || 'Transferência entre contas próprias (saída)',
          isInternalTransfer: true,
          userId: req.auth!.userId,
        });
        return { ok: true, preservesFinancialResult: true };
      });
      res.status(201).json(result);
    });

    router.post('/ofx-import', requirePermission(db, 'caixa.gerenciar'), (req, res) => {
      const { ofxContent } = req.body || {};
      if (!ofxContent) {
        res.status(400).json({ error: 'Conteúdo OFX é obrigatório.' });
        return;
      }
      const blocks = String(ofxContent).split('<STMTTRN>').slice(1);
      let imported = 0;
      withTransaction(db, () => {
        for (const blk of blocks) {
          const getTag = (tag: string) => {
            const m = new RegExp(`<${tag}>([^<\\r\\n]+)`).exec(blk);
            return m ? m[1].trim() : '';
          };
          const amount = Number(getTag('TRNAMT') || 0);
          const memo = getTag('MEMO') || 'Lançamento OFX';
          const fitid = getTag('FITID');
          if (!amount) continue;
          bus.call('caixa.registrarMovimento', {
            companyId: req.auth!.companyId,
            branchId: req.auth!.branchId,
            type: amount >= 0 ? 'ENTRADA' : 'SAIDA',
            amount: Math.abs(amount),
            paymentMethod: 'OFX',
            description: `[OFX ${fitid}] ${memo}`,
            originModule: 'caixa-bancos',
            originId: fitid,
            userId: req.auth!.userId,
          });
          imported++;
        }
      });
      res.status(201).json({ imported });
    });

    return router;
  },
};
