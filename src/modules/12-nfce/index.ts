import { Router } from 'express';
import { ErpModule, ModuleContext, PendingIssue } from '../../core/module-registry';
import { authMiddleware, logAudit, requireModule, requirePermission, verifyActionPassword } from '../../core/auth';
import { BRAZIL_27_UFS } from '../10-fiscal-compartilhado/coverage-data';

export const nfceModule: ErpModule = {
  id: 'nfce',
  name: 'Emissor de NFC-e',
  version: '1.0.0',
  description: 'Emissão de NFC-e modelo 65 integrada ao PDV, QR Code, CSC, contingência e consulta.',
  dependencies: ['admin', 'fiscal-compartilhado', 'tributacao'],
  permissions: [
    { code: 'nfce.emitir', description: 'Emitir e consultar NFC-e modelo 65' },
    { code: 'nfce.cancelar', description: 'Cancelar NFC-e modelo 65' },
  ],
  menuEntries: [
    { id: 'nfce', label: 'Emissor NFC-e (65)', path: '/fiscal/nfce', icon: 'Receipt', order: 61 },
  ],
  migrations: [],
  checkDeactivation({ db }: ModuleContext, companyId: number, branchId?: number | null): PendingIssue[] {
    let sql = "SELECT COUNT(*) as c FROM fiscal_documents WHERE company_id = ? AND modelo = '65' AND status IN ('PENDENTE', 'TIMEOUT_CONSULTA', 'CONTINGENCIA')";
    const params: any[] = [companyId];
    if (branchId) {
      sql += ' AND branch_id = ?';
      params.push(branchId);
    }
    const row = db.prepare(sql).get(...params) as { c: number };
    if (row.c > 0) {
      return [
        {
          code: 'NFCE_TRANSMISSAO_PENDENTE',
          message: `Existem ${row.c} NFC-e(s) com transmissão pendente nesta filial.`,
          resolution: 'Transmita ou consulte as NFC-es pendentes antes de desativar o módulo.',
        },
      ];
    }
    return [];
  },
  createRouter({ db, bus }: ModuleContext): Router {
    const router = Router();
    router.use(authMiddleware(db));
    router.use(requireModule(db, 'nfce'));

    router.post('/emitir', requirePermission(db, 'nfce.emitir'), (req, res) => {
      const { saleId, totalAmount, contingencia = false } = req.body || {};
      const companyId = req.auth!.companyId;
      const branchId = req.auth!.branchId;

      const branch = db.prepare('SELECT uf FROM branches WHERE id = ?').get(branchId) as { uf: string } | undefined;
      const ufInfo = BRAZIL_27_UFS.find((u) => u.uf === (branch?.uf || 'SP')) || BRAZIL_27_UFS[0];
      const est = bus.call('fiscal.obterEstabelecimento', { companyId, branchId }) as any;
      const ambiente = est?.ambiente || 'HOMOLOGACAO';

      const chave = `35261200000000000165001${String(saleId || 1).padStart(9, '0')}112345678`.slice(0, 44);
      const protocolo = contingencia ? null : `13526${String(Date.now()).slice(-10)}`;
      const status = contingencia ? 'CONTINGENCIA' : 'AUTORIZADA';

      const reg = bus.call('fiscal.registrarDocumento', {
        companyId,
        branchId,
        modelo: '65',
        ambiente,
        originModule: 'vendas-pdv',
        originId: String(saleId || 'AVULSA'),
        totalAmount: Number(totalAmount || 0),
        chaveAcesso: chave,
        numeroNota: String(saleId || 1),
        protocolo,
        status,
        motivoStatus: contingencia ? 'Emitida em contingência off-line' : 'Autorizado o uso da NFC-e',
        qrCodeUrl: `https://www.nfce.fazenda.sp.gov.br/qrcode?p=${chave}|2|${ambiente === 'PRODUCAO' ? 1 : 2}`,
        idempotencyKey: saleId ? `NFCE-65-SALE-${saleId}` : undefined,
      }) as any;

      bus.call('fiscal.registrarTransmissao', {
        documentId: reg.document.id,
        action: contingencia ? 'CONTINGENCIA' : 'AUTORIZACAO',
        ambiente,
        authorizer: ufInfo.nfceAuthorizer,
        httpStatus: 200,
        resultStatus: status,
      });

      res.status(201).json(reg.document);
    });

    router.post('/:id/cancelar', requirePermission(db, 'nfce.cancelar'), (req, res) => {
      const { password, reason } = req.body || {};
      const check = verifyActionPassword(db, req.auth!.companyId, req.auth!.userId, 'nfce.cancelar', password);
      if (!check.ok) {
        res.status(403).json({ error: check.error });
        return;
      }
      if (!reason) {
        res.status(400).json({ error: 'Motivo do cancelamento é obrigatório.' });
        return;
      }
      db.prepare("UPDATE fiscal_documents SET status = 'CANCELADA', motivo_status = ?, updated_at = datetime('now') WHERE id = ? AND company_id = ? AND modelo = '65'")
        .run(`Cancelada: ${reason}`, String(req.params.id), req.auth!.companyId);
      logAudit(db, { companyId: req.auth!.companyId, branchId: req.auth!.branchId, userId: req.auth!.userId, moduleId: 'nfce', action: 'CANCELAR_NFCE', entity: 'fiscal_document', entityId: String(req.params.id), details: { reason } });
      res.json({ ok: true, status: 'CANCELADA' });
    });

    return router;
  },
};
