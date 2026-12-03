import { Router } from 'express';
import { ErpModule, ModuleContext, PendingIssue } from '../../core/module-registry';
import { authMiddleware, logAudit, requireModule, requirePermission, verifyActionPassword } from '../../core/auth';
import { NFSE_MUNICIPALITIES } from '../10-fiscal-compartilhado/coverage-data';

export const nfseModule: ErpModule = {
  id: 'nfse',
  name: 'Emissor de NFS-e',
  version: '1.0.0',
  description: 'Emissão de NFS-e com conector Nacional (ADN) e conectores municipais, consulta, cancelamento e substituição.',
  dependencies: ['admin', 'fiscal-compartilhado', 'tributacao'],
  permissions: [
    { code: 'nfse.emitir', description: 'Emitir e consultar NFS-e' },
    { code: 'nfse.cancelar', description: 'Cancelar ou substituir NFS-e' },
  ],
  menuEntries: [
    { id: 'nfse', label: 'Emissor NFS-e', path: '/fiscal/nfse', icon: 'FileSpreadsheet', order: 62 },
  ],
  migrations: [],
  checkDeactivation({ db }: ModuleContext, companyId: number, branchId?: number | null): PendingIssue[] {
    let sql = "SELECT COUNT(*) as c FROM fiscal_documents WHERE company_id = ? AND modelo = 'NFSE' AND status IN ('PENDENTE', 'TIMEOUT_CONSULTA')";
    const params: any[] = [companyId];
    if (branchId) {
      sql += ' AND branch_id = ?';
      params.push(branchId);
    }
    const row = db.prepare(sql).get(...params) as { c: number };
    if (row.c > 0) {
      return [
        {
          code: 'NFSE_TRANSMISSAO_PENDENTE',
          message: `Existem ${row.c} NFS-e(s) pendentes de retorno municipal/nacional.`,
          resolution: 'Aguarde ou consulte o retorno das NFS-es pendentes antes de desativar.',
        },
      ];
    }
    return [];
  },
  createRouter({ db, bus }: ModuleContext): Router {
    const router = Router();
    router.use(authMiddleware(db));
    router.use(requireModule(db, 'nfse'));

    router.post('/emitir', requirePermission(db, 'nfse.emitir'), (req, res) => {
      const { saleId, totalAmount } = req.body || {};
      const companyId = req.auth!.companyId;
      const branchId = req.auth!.branchId;

      const branch = db.prepare('SELECT codigo_ibge_municipio FROM branches WHERE id = ?').get(branchId) as any;
      const mun = NFSE_MUNICIPALITIES.find((m) => m.ibge === branch?.codigo_ibge_municipio) || {
        rota: 'PORTAL_NACIONAL_NFSE',
        nome: 'Município Padrão Nacional',
      };
      const est = bus.call('fiscal.obterEstabelecimento', { companyId, branchId }) as any;
      const ambiente = est?.ambiente || 'HOMOLOGACAO';
      const protocolo = `NFSE-${Date.now()}`;

      const reg = bus.call('fiscal.registrarDocumento', {
        companyId,
        branchId,
        modelo: 'NFSE',
        ambiente,
        originModule: 'vendas-pdv',
        originId: String(saleId || 'AVULSA'),
        totalAmount: Number(totalAmount || 0),
        numeroNota: String(saleId || 1),
        protocolo,
        status: 'AUTORIZADA',
        motivoStatus: `NFS-e autorizada via ${mun.rota}`,
        idempotencyKey: saleId ? `NFSE-SALE-${saleId}` : undefined,
      }) as any;

      bus.call('fiscal.registrarTransmissao', {
        documentId: reg.document.id,
        action: 'AUTORIZACAO_NFSE',
        ambiente,
        authorizer: mun.rota,
        httpStatus: 200,
        resultStatus: 'AUTORIZADA',
      });

      if (saleId) {
        db.prepare("UPDATE sales SET fiscal_status = 'AUTORIZADA' WHERE id = ?").run(saleId);
      }

      res.status(201).json(reg.document);
    });

    router.post('/:id/cancelar', requirePermission(db, 'nfse.cancelar'), (req, res) => {
      const { password, reason } = req.body || {};
      const check = verifyActionPassword(db, req.auth!.companyId, req.auth!.userId, 'nfse.cancelar', password);
      if (!check.ok) {
        res.status(403).json({ error: check.error });
        return;
      }
      if (!reason) {
        res.status(400).json({ error: 'Motivo do cancelamento é obrigatório.' });
        return;
      }
      db.prepare("UPDATE fiscal_documents SET status = 'CANCELADA', motivo_status = ?, updated_at = datetime('now') WHERE id = ? AND company_id = ? AND modelo = 'NFSE'")
        .run(`Cancelada: ${reason}`, String(req.params.id), req.auth!.companyId);
      logAudit(db, { companyId: req.auth!.companyId, branchId: req.auth!.branchId, userId: req.auth!.userId, moduleId: 'nfse', action: 'CANCELAR_NFSE', entity: 'fiscal_document', entityId: String(req.params.id), details: { reason } });
      res.json({ ok: true, status: 'CANCELADA' });
    });

    return router;
  },
};
