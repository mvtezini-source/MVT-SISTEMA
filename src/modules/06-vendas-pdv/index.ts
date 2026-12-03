import { Router } from 'express';
import { ErpModule, ModuleContext } from '../../core/module-registry';
import { authMiddleware, isModuleActiveForBranch, logAudit, requireModule, requirePermission, verifyActionPassword } from '../../core/auth';
import { withTransaction } from '../../core/db';

export const vendasPdvModule: ErpModule = {
  id: 'vendas-pdv',
  name: 'Vendas e PDV',
  version: '1.0.0',
  description: 'Orçamento, pedido, venda de balcão, venda mista (produtos e serviços), pagamentos divididos e devoluções.',
  dependencies: ['admin', 'clientes-fornecedores', 'produtos-servicos', 'financeiro'],
  permissions: [
    { code: 'vendas.consultar', description: 'Consultar vendas, orçamentos e pedidos' },
    { code: 'vendas.registrar', description: 'Registrar vendas e orçamentos' },
    { code: 'vendas.desconto', description: 'Aplicar descontos em vendas' },
    { code: 'vendas.devolver', description: 'Registrar devoluções e estornos de vendas' },
  ],
  menuEntries: [
    { id: 'vendas', label: 'Vendas e PDV', path: '/vendas', icon: 'ShoppingCart', order: 10 },
    { id: 'acao-nova-venda', label: 'Nova venda', path: '/vendas/nova', icon: 'PlusCircle', order: 1, quickAction: true },
  ],
  migrations: [
    {
      id: '001_sales',
      sql: `
        CREATE TABLE IF NOT EXISTS sales (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          company_id INTEGER NOT NULL,
          branch_id INTEGER NOT NULL,
          partner_id INTEGER,
          seller_user_id INTEGER,
          stage TEXT NOT NULL DEFAULT 'VENDA' CHECK (stage IN ('ORCAMENTO', 'PEDIDO', 'VENDA', 'DEVOLVIDA', 'CANCELADA')),
          total_products REAL NOT NULL DEFAULT 0,
          total_services REAL NOT NULL DEFAULT 0,
          discount_amount REAL NOT NULL DEFAULT 0,
          total_amount REAL NOT NULL,
          paid_amount REAL NOT NULL DEFAULT 0,
          receivable_amount REAL NOT NULL DEFAULT 0,
          commercial_status TEXT NOT NULL DEFAULT 'CONCLUIDA',
          fiscal_status TEXT NOT NULL DEFAULT 'PENDENTE',
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS sale_items (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
          item_id INTEGER NOT NULL,
          item_type TEXT NOT NULL CHECK (item_type IN ('PRODUTO', 'SERVICO')),
          description TEXT NOT NULL,
          quantity REAL NOT NULL,
          unit_price REAL NOT NULL,
          total_price REAL NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sale_payments (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
          method TEXT NOT NULL,
          amount REAL NOT NULL,
          installments INTEGER NOT NULL DEFAULT 1,
          is_immediate INTEGER NOT NULL DEFAULT 1
        );

        CREATE TABLE IF NOT EXISTS sale_returns (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          company_id INTEGER NOT NULL,
          branch_id INTEGER NOT NULL,
          sale_id INTEGER NOT NULL REFERENCES sales(id),
          amount REAL NOT NULL,
          reason TEXT NOT NULL,
          user_id INTEGER,
          status TEXT NOT NULL DEFAULT 'PROCESSADA',
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
      `,
    },
  ],
  createRouter({ db, bus }: ModuleContext): Router {
    const router = Router();
    router.use(authMiddleware(db));
    router.use(requireModule(db, 'vendas-pdv'));

    router.get('/', requirePermission(db, 'vendas.consultar'), (req, res) => {
      const rows = db
        .prepare(
          `SELECT s.*, p.nome_razao as partner_name
           FROM sales s
           LEFT JOIN partners p ON p.id = s.partner_id
           WHERE s.company_id = ? AND s.branch_id = ?
           ORDER BY s.id DESC LIMIT 100`
        )
        .all(req.auth!.companyId, req.auth!.branchId);
      res.json(rows);
    });

    router.get('/:id', requirePermission(db, 'vendas.consultar'), (req, res) => {
      const saleId = String(req.params.id);
      const sale = db
        .prepare('SELECT * FROM sales WHERE id = ? AND company_id = ? AND branch_id = ?')
        .get(saleId, req.auth!.companyId, req.auth!.branchId);
      if (!sale) {
        res.status(404).json({ error: 'Venda não encontrada.' });
        return;
      }
      const items = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(saleId);
      const payments = db.prepare('SELECT * FROM sale_payments WHERE sale_id = ?').all(saleId);
      const titles = db
        .prepare("SELECT * FROM financial_titles WHERE origin_module = 'vendas-pdv' AND origin_id = ?")
        .all(saleId);
      const stockMovements = isModuleActiveForBranch(db, 'estoque', req.auth!.companyId, req.auth!.branchId)
        ? db
            .prepare("SELECT * FROM stock_movements WHERE origin_module = 'vendas-pdv' AND origin_id = ?")
            .all(saleId)
        : [];
      const fiscalDocs = db
        .prepare("SELECT * FROM fiscal_documents WHERE origin_module = 'vendas-pdv' AND origin_id = ?")
        .all(saleId);

      res.json({ sale, items, payments, titles, stockMovements, fiscalDocs });
    });

    router.post('/', requirePermission(db, 'vendas.registrar'), (req, res) => {
      const { partnerId, stage = 'VENDA', items = [], payments = [], discountAmount = 0 } = req.body || {};
      if (!Array.isArray(items) || items.length === 0) {
        res.status(400).json({ error: 'A venda deve possuir ao menos um item.' });
        return;
      }

      const companyId = req.auth!.companyId;
      const branchId = req.auth!.branchId;
      const stockActive = isModuleActiveForBranch(db, 'estoque', companyId, branchId);

      const result = withTransaction(db, () => {
        let totalProducts = 0;
        let totalServices = 0;
        const resolvedItems: any[] = [];

        for (const it of items) {
          const catalogItem = bus.call('catalogo.buscarItem', { companyId, id: it.itemId }) as any;
          if (!catalogItem) {
            throw new Error(`Item de catálogo não encontrado: ${it.itemId}`);
          }
          const qty = Number(it.quantity);
          const unitPrice = it.unitPrice != null ? Number(it.unitPrice) : Number(catalogItem.preco);
          const lineTotal = Number((qty * unitPrice).toFixed(2));
          if (catalogItem.tipo === 'PRODUTO') totalProducts += lineTotal;
          else totalServices += lineTotal;

          resolvedItems.push({
            itemId: catalogItem.id,
            itemType: catalogItem.tipo,
            description: catalogItem.nome,
            quantity: qty,
            unitPrice,
            totalPrice: lineTotal,
          });
        }

        const totalAmount = Number((totalProducts + totalServices - Number(discountAmount || 0)).toFixed(2));

        let paidImmediate = 0;
        let receivableAmount = 0;
        for (const pay of payments) {
          const amt = Number(pay.amount);
          if (pay.method === 'PRAZO' || pay.method === 'BOLETO') {
            receivableAmount += amt;
          } else {
            paidImmediate += amt;
          }
        }
        paidImmediate = Number(paidImmediate.toFixed(2));
        receivableAmount = Number(receivableAmount.toFixed(2));

        const saleInfo = db
          .prepare(
            `INSERT INTO sales (
               company_id, branch_id, partner_id, seller_user_id, stage,
               total_products, total_services, discount_amount, total_amount,
               paid_amount, receivable_amount, commercial_status, fiscal_status
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            companyId,
            branchId,
            partnerId ?? null,
            req.auth!.userId,
            stage,
            totalProducts,
            totalServices,
            Number(discountAmount || 0),
            totalAmount,
            paidImmediate,
            receivableAmount,
            stage === 'VENDA' ? 'CONCLUIDA' : stage,
            'PENDENTE'
          );

        const saleId = Number(saleInfo.lastInsertRowid);

        for (const ri of resolvedItems) {
          db.prepare(
            `INSERT INTO sale_items (sale_id, item_id, item_type, description, quantity, unit_price, total_price)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          ).run(saleId, ri.itemId, ri.itemType, ri.description, ri.quantity, ri.unitPrice, ri.totalPrice);

          // Baixa estoque apenas para PRODUTO e quando stage === 'VENDA' e módulo Estoque ativo
          if (stage === 'VENDA' && ri.itemType === 'PRODUTO' && stockActive && bus.has('estoque.movimentar')) {
            bus.call('estoque.movimentar', {
              companyId,
              branchId,
              itemId: ri.itemId,
              type: 'SAIDA',
              quantity: ri.quantity,
              originModule: 'vendas-pdv',
              originId: String(saleId),
              reason: `Venda #${saleId}`,
              userId: req.auth!.userId,
              referenceKey: `VENDA-${saleId}-ITEM-${ri.itemId}`,
            });
          }
        }

        const generatedTitles: number[] = [];
        for (let idx = 0; idx < payments.length; idx++) {
          const pay = payments[idx];
          const amt = Number(pay.amount);
          const isImmediate = pay.method !== 'PRAZO' && pay.method !== 'BOLETO';

          db.prepare(
            'INSERT INTO sale_payments (sale_id, method, amount, installments, is_immediate) VALUES (?, ?, ?, ?, ?)'
          ).run(saleId, pay.method, amt, pay.installments ?? 1, isImmediate ? 1 : 0);

          if (stage === 'VENDA') {
            if (isImmediate) {
              if (bus.has('caixa.registrarMovimento')) {
                bus.call('caixa.registrarMovimento', {
                  companyId,
                  branchId,
                  type: 'ENTRADA',
                  amount: amt,
                  paymentMethod: pay.method,
                  description: `Recebimento à vista Venda #${saleId} (${pay.method})`,
                  originModule: 'vendas-pdv',
                  originId: String(saleId),
                  userId: req.auth!.userId,
                });
              }
            } else {
              const numInstallments = Number(pay.installments || 1);
              const baseVal = Number((amt / numInstallments).toFixed(2));
              for (let pNum = 1; pNum <= numInstallments; pNum++) {
                const instVal =
                  pNum === numInstallments ? Number((amt - baseVal * (numInstallments - 1)).toFixed(2)) : baseVal;
                const due = new Date();
                due.setDate(due.getDate() + 30 * pNum);
                const tRes = bus.call('financeiro.gerarTitulo', {
                  companyId,
                  branchId,
                  type: 'RECEBER',
                  partnerId: partnerId ?? null,
                  originModule: 'vendas-pdv',
                  originId: String(saleId),
                  installmentNumber: pNum,
                  totalInstallments: numInstallments,
                  description: `Venda #${saleId} - Parcela ${pNum}/${numInstallments}`,
                  originalAmount: instVal,
                  dueDate: pay.dueDate || due.toISOString().slice(0, 10),
                  referenceKey: `VENDA-${saleId}-PAY-${idx}-PARC-${pNum}`,
                }) as any;
                generatedTitles.push(tRes.titleId);
              }
            }
          }
        }

        logAudit(db, {
          companyId,
          branchId,
          userId: req.auth!.userId,
          moduleId: 'vendas-pdv',
          action: 'REGISTRAR_VENDA',
          entity: 'sale',
          entityId: String(saleId),
          details: { totalAmount, paidImmediate, receivableAmount, stage },
        });

        return {
          saleId,
          totalAmount,
          totalProducts,
          totalServices,
          paidAmount: paidImmediate,
          receivableAmount,
          generatedTitles,
          commercialStatus: stage === 'VENDA' ? 'CONCLUIDA' : stage,
          fiscalStatus: 'PENDENTE',
        };
      });

      res.status(201).json(result);
    });

    router.post('/:id/devolucao', requirePermission(db, 'vendas.devolver'), (req, res) => {
      const saleId = Number(req.params.id);
      const { reason } = req.body || {};
      if (!reason) {
        res.status(400).json({ error: 'Motivo da devolução é obrigatório.' });
        return;
      }
      const companyId = req.auth!.companyId;
      const branchId = req.auth!.branchId;
      const sale = db.prepare('SELECT * FROM sales WHERE id = ? AND company_id = ?').get(saleId, companyId) as any;
      if (!sale) {
        res.status(404).json({ error: 'Venda não encontrada.' });
        return;
      }

      const result = withTransaction(db, () => {
        const items = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(saleId) as any[];
        if (isModuleActiveForBranch(db, 'estoque', companyId, branchId) && bus.has('estoque.movimentar')) {
          for (const it of items) {
            if (it.item_type === 'PRODUTO') {
              bus.call('estoque.movimentar', {
                companyId,
                branchId,
                itemId: it.item_id,
                type: 'DEVOLUCAO',
                quantity: it.quantity,
                originModule: 'vendas-pdv',
                originId: String(saleId),
                reason: `Devolução Venda #${saleId}: ${reason}`,
                userId: req.auth!.userId,
                referenceKey: `DEVOLUCAO-${saleId}-ITEM-${it.item_id}`,
              });
            }
          }
        }

        db.prepare("UPDATE sales SET stage = 'DEVOLVIDA', commercial_status = 'DEVOLVIDA' WHERE id = ?").run(saleId);
        const info = db
          .prepare(
            'INSERT INTO sale_returns (company_id, branch_id, sale_id, amount, reason, user_id) VALUES (?, ?, ?, ?, ?, ?)'
          )
          .run(companyId, branchId, saleId, sale.total_amount, reason, req.auth!.userId);

        logAudit(db, {
          companyId,
          branchId,
          userId: req.auth!.userId,
          moduleId: 'vendas-pdv',
          action: 'DEVOLUCAO_VENDA',
          entity: 'sale',
          entityId: String(saleId),
          details: { amount: sale.total_amount, reason },
        });

        return { returnId: Number(info.lastInsertRowid), saleId, status: 'DEVOLVIDA' };
      });

      res.status(201).json(result);
    });

    router.post('/:id/cancelar', requirePermission(db, 'vendas.devolver'), (req, res) => {
      const { password, reason } = req.body || {};
      const check = verifyActionPassword(db, req.auth!.companyId, req.auth!.userId, 'vendas.devolver', password);
      if (!check.ok) {
        res.status(403).json({ error: check.error });
        return;
      }
      if (!reason) {
        res.status(400).json({ error: 'Motivo do cancelamento é obrigatório.' });
        return;
      }
      db.prepare("UPDATE sales SET stage = 'CANCELADA', commercial_status = 'CANCELADA' WHERE id = ? AND company_id = ?")
        .run(String(req.params.id), req.auth!.companyId);
      logAudit(db, { companyId: req.auth!.companyId, branchId: req.auth!.branchId, userId: req.auth!.userId, moduleId: 'vendas-pdv', action: 'CANCELAR_PEDIDO', entity: 'sale', entityId: String(req.params.id), details: { reason } });
      res.json({ ok: true, status: 'CANCELADA' });
    });

    return router;
  },
};
