import { Router } from 'express';
import { ErpModule, ModuleContext } from '../../core/module-registry';
import { authMiddleware, requireModule, requirePermission } from '../../core/auth';

export const relatoriosModule: ErpModule = {
  id: 'relatorios',
  name: 'Relatórios e Indicadores',
  version: '1.0.0',
  description: 'Vendas por período, posição de estoque, títulos vencidos, fluxo de caixa previsto/realizado e situação fiscal.',
  dependencies: ['admin'],
  permissions: [
    { code: 'relatorios.consultar', description: 'Consultar relatórios e indicadores gerenciais' },
  ],
  menuEntries: [
    { id: 'relatorios', label: 'Relatórios', path: '/relatorios', icon: 'BarChart3', order: 80 },
  ],
  migrations: [],
  createRouter({ db }: ModuleContext): Router {
    const router = Router();
    router.use(authMiddleware(db));
    router.use(requireModule(db, 'relatorios'));

    router.get('/resumo', requirePermission(db, 'relatorios.consultar'), (req, res) => {
      const companyId = req.auth!.companyId;
      const branchId = req.auth!.branchId;

      const vendas = db
        .prepare("SELECT COUNT(*) as qtd, COALESCE(SUM(total_amount), 0) as total FROM sales WHERE company_id = ? AND branch_id = ? AND stage = 'VENDA'")
        .get(companyId, branchId) as any;

      const receberAberto = db
        .prepare("SELECT COUNT(*) as qtd, COALESCE(SUM(open_balance), 0) as total FROM financial_titles WHERE company_id = ? AND branch_id = ? AND type = 'RECEBER' AND status IN ('ABERTO', 'PARCIAL')")
        .get(companyId, branchId) as any;

      const pagarAberto = db
        .prepare("SELECT COUNT(*) as qtd, COALESCE(SUM(open_balance), 0) as total FROM financial_titles WHERE company_id = ? AND branch_id = ? AND type = 'PAGAR' AND status IN ('ABERTO', 'PARCIAL')")
        .get(companyId, branchId) as any;

      const docsFiscais = db
        .prepare('SELECT status, COUNT(*) as qtd FROM fiscal_documents WHERE company_id = ? AND branch_id = ? GROUP BY status')
        .all(companyId, branchId);

      res.json({
        vendas,
        receberAberto,
        pagarAberto,
        docsFiscais,
      });
    });

    return router;
  },
};
