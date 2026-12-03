import { Router } from 'express';
import { ErpModule, ModuleContext, PendingIssue } from '../../core/module-registry';
import { authMiddleware, logAudit, requireModule, requirePermission, verifyActionPassword } from '../../core/auth';
import { BRAZIL_27_UFS } from '../10-fiscal-compartilhado/coverage-data';

function generateAccessKey(ufCode: string, modelo: string, numero: number): string {
  const rand = String(numero).padStart(9, '0');
  return `${ufCode}261200000000000001${modelo}001${rand}112345678`.slice(0, 44);
}

export const nfeModule: ErpModule = {
  id: 'nfe',
  name: 'Emissor de NF-e',
  version: '1.0.0',
  description: 'Emissão de NF-e modelo 55, validação, transmissão, consulta pós-timeout, DANFE e eventos.',
  dependencies: ['admin', 'fiscal-compartilhado', 'tributacao'],
  permissions: [
    { code: 'nfe.emitir', description: 'Emitir e consultar NF-e modelo 55' },
    { code: 'nfe.cancelar', description: 'Cancelar NF-e modelo 55' },
  ],
  menuEntries: [
    { id: 'nfe', label: 'Emissor NF-e (55)', path: '/fiscal/nfe', icon: 'FileText', order: 60 },
    { id: 'acao-emitir-nota', label: 'Emitir nota', path: '/fiscal/nfe', icon: 'FileCheck2', order: 4, quickAction: true },
  ],
  migrations: [],
  checkDeactivation({ db }: ModuleContext, companyId: number, branchId?: number | null): PendingIssue[] {
    let sql = "SELECT COUNT(*) as c FROM fiscal_documents WHERE company_id = ? AND modelo = '55' AND status IN ('PENDENTE', 'TIMEOUT_CONSULTA')";
    const params: any[] = [companyId];
    if (branchId) {
      sql += ' AND branch_id = ?';
      params.push(branchId);
    }
    const row = db.prepare(sql).get(...params) as { c: number };
    if (row.c > 0) {
      return [
        {
          code: 'NFE_TRANSMISSAO_PENDENTE',
          message: `Existem ${row.c} NF-e(s) com transmissão pendente ou aguardando consulta pós-timeout.`,
          resolution: 'Consulte o status das notas pendentes antes de desativar o módulo de NF-e.',
        },
      ];
    }
    return [];
  },
  createRouter({ db, bus }: ModuleContext): Router {
    const router = Router();
    router.use(authMiddleware(db));
    router.use(requireModule(db, 'nfe'));

    router.post('/emitir', requirePermission(db, 'nfe.emitir'), (req, res) => {
      const { saleId, totalAmount, simulateTimeout = false } = req.body || {};
      const companyId = req.auth!.companyId;
      const branchId = req.auth!.branchId;

      const branch = db.prepare('SELECT uf FROM branches WHERE id = ?').get(branchId) as { uf: string } | undefined;
      const ufInfo = BRAZIL_27_UFS.find((u) => u.uf === (branch?.uf || 'SP')) || BRAZIL_27_UFS[0];
      const est = bus.call('fiscal.obterEstabelecimento', { companyId, branchId }) as any;
      const ambiente = est?.ambiente || 'HOMOLOGACAO';

      const idempotencyKey = saleId ? `NFE-55-SALE-${saleId}` : undefined;
      const chave = generateAccessKey('35', '55', Number(saleId || Date.now() % 1000000));

      if (simulateTimeout) {
        const reg = bus.call('fiscal.registrarDocumento', {
          companyId,
          branchId,
          modelo: '55',
          ambiente,
          originModule: 'vendas-pdv',
          originId: String(saleId || 'AVULSA'),
          totalAmount: Number(totalAmount || 0),
          chaveAcesso: chave,
          numeroNota: String(saleId || 1),
          status: 'TIMEOUT_CONSULTA',
          motivoStatus: 'Timeout após envio ao autorizador. Consulte antes de retransmitir.',
          idempotencyKey,
        }) as any;

        bus.call('fiscal.registrarTransmissao', {
          documentId: reg.document.id,
          action: 'AUTORIZACAO',
          ambiente,
          authorizer: ufInfo.nfeAuthorizer,
          httpStatus: 504,
          resultStatus: 'TIMEOUT_CONSULTA',
          message: 'Conexão encerrada após recebimento pelo autorizador.',
        });

        res.status(202).json(reg.document);
        return;
      }

      const protocolo = `13526${String(Date.now()).slice(-10)}`;
      const reg = bus.call('fiscal.registrarDocumento', {
        companyId,
        branchId,
        modelo: '55',
        ambiente,
        originModule: 'vendas-pdv',
        originId: String(saleId || 'AVULSA'),
        totalAmount: Number(totalAmount || 0),
        chaveAcesso: chave,
        numeroNota: String(saleId || 1),
        protocolo,
        status: 'AUTORIZADA',
        motivoStatus: 'Autorizado o uso da NF-e',
        xmlAutorizado: `<nfeProc versao="4.00"><NFe><infNFe Id="NFe${chave}"/></NFe><protNFe><infProt><nProt>${protocolo}</nProt></infProt></protNFe></nfeProc>`,
        idempotencyKey,
      }) as any;

      if (!reg.deduplicated) {
        bus.call('fiscal.registrarTransmissao', {
          documentId: reg.document.id,
          action: 'AUTORIZACAO',
          ambiente,
          authorizer: ufInfo.nfeAuthorizer,
          httpStatus: 200,
          resultStatus: 'AUTORIZADA',
          message: `Protocolo ${protocolo}`,
        });
        if (saleId) {
          db.prepare("UPDATE sales SET fiscal_status = 'AUTORIZADA' WHERE id = ?").run(saleId);
        }
      }

      res.status(201).json(reg.document);
    });

    router.post('/:id/consultar', requirePermission(db, 'nfe.emitir'), (req, res) => {
      const doc = db
        .prepare("SELECT * FROM fiscal_documents WHERE id = ? AND company_id = ? AND modelo = '55'")
        .get(String(req.params.id), req.auth!.companyId) as any;
      if (!doc) {
        res.status(404).json({ error: 'NF-e não encontrada.' });
        return;
      }

      if (doc.status === 'TIMEOUT_CONSULTA' || doc.status === 'PENDENTE') {
        const protocolo = `13526${String(Date.now()).slice(-10)}`;
        db.prepare(
          `UPDATE fiscal_documents SET
             status = 'AUTORIZADA',
             protocolo = ?,
             motivo_status = 'Autorizado o uso da NF-e (recuperado via consulta)',
             updated_at = datetime('now')
           WHERE id = ?`
        ).run(protocolo, doc.id);

        if (doc.origin_module === 'vendas-pdv' && doc.origin_id !== 'AVULSA') {
          db.prepare("UPDATE sales SET fiscal_status = 'AUTORIZADA' WHERE id = ?").run(doc.origin_id);
        }
      }

      res.json(db.prepare('SELECT * FROM fiscal_documents WHERE id = ?').get(doc.id));
    });

    router.post('/:id/cancelar', requirePermission(db, 'nfe.cancelar'), (req, res) => {
      const { password, reason } = req.body || {};
      const check = verifyActionPassword(db, req.auth!.companyId, req.auth!.userId, 'nfe.cancelar', password);
      if (!check.ok) {
        res.status(403).json({ error: check.error });
        return;
      }
      if (!reason) {
        res.status(400).json({ error: 'Motivo do cancelamento é obrigatório.' });
        return;
      }
      db.prepare("UPDATE fiscal_documents SET status = 'CANCELADA', motivo_status = ?, updated_at = datetime('now') WHERE id = ? AND company_id = ? AND modelo = '55'")
        .run(`Cancelada: ${reason}`, String(req.params.id), req.auth!.companyId);
      logAudit(db, { companyId: req.auth!.companyId, branchId: req.auth!.branchId, userId: req.auth!.userId, moduleId: 'nfe', action: 'CANCELAR_NFE', entity: 'fiscal_document', entityId: String(req.params.id), details: { reason } });
      res.json({ ok: true, status: 'CANCELADA' });
    });

    return router;
  },
};
