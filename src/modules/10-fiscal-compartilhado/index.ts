import { Router } from 'express';
import { ErpModule, ModuleContext } from '../../core/module-registry';
import { authMiddleware, requireModule, requirePermission } from '../../core/auth';
import { encryptSecret } from '../../core/crypto';
import { BRAZIL_27_UFS, NFSE_MUNICIPALITIES } from './coverage-data';
import { streamFiscalPdf } from './sefaz-client';

export const fiscalCompartilhadoModule: ErpModule = {
  id: 'fiscal-compartilhado',
  name: 'Fiscal Compartilhado',
  version: '1.0.0',
  description: 'Estabelecimentos, ambientes, certificados protegidos, auditoria de transmissões e matriz de cobertura fiscal.',
  dependencies: ['admin', 'tributacao'],
  permissions: [
    { code: 'fiscal.consultar', description: 'Consultar documentos fiscais e cobertura' },
    { code: 'fiscal.configurar', description: 'Configurar estabelecimentos, certificados e ambientes' },
  ],
  menuEntries: [
    { id: 'fiscal-cobertura', label: 'Cobertura Fiscal', path: '/fiscal/cobertura', icon: 'Map', order: 55 },
    { id: 'fiscal-config', label: 'Configuração Fiscal', path: '/fiscal/config', icon: 'FileCheck', order: 56 },
  ],
  migrations: [
    {
      id: '001_fiscal_shared',
      sql: `
        CREATE TABLE IF NOT EXISTS fiscal_establishments (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          company_id INTEGER NOT NULL,
          branch_id INTEGER NOT NULL,
          ambiente TEXT NOT NULL DEFAULT 'HOMOLOGACAO' CHECK (ambiente IN ('HOMOLOGACAO', 'PRODUCAO')),
          cert_encrypted TEXT,
          cert_valid_until TEXT,
          csc_id TEXT,
          csc_token_encrypted TEXT,
          nfse_regime TEXT DEFAULT 'NACIONAL',
          nfse_credencial_encrypted TEXT,
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE(company_id, branch_id)
        );

        CREATE TABLE IF NOT EXISTS fiscal_documents (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          company_id INTEGER NOT NULL,
          branch_id INTEGER NOT NULL,
          modelo TEXT NOT NULL CHECK (modelo IN ('55', '65', 'NFSE')),
          ambiente TEXT NOT NULL DEFAULT 'HOMOLOGACAO',
          origin_module TEXT NOT NULL,
          origin_id TEXT NOT NULL,
          total_amount REAL NOT NULL,
          chave_acesso TEXT,
          numero_nota TEXT,
          serie TEXT DEFAULT '1',
          protocolo TEXT,
          status TEXT NOT NULL DEFAULT 'PENDENTE' CHECK (
            status IN ('PENDENTE', 'TRANSMITIDA', 'TIMEOUT_CONSULTA', 'AUTORIZADA', 'REJEITADA', 'CANCELADA', 'CONTINGENCIA')
          ),
          motivo_status TEXT,
          xml_autorizado TEXT,
          qr_code_url TEXT,
          idempotency_key TEXT UNIQUE,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS fiscal_transmissions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          document_id INTEGER NOT NULL REFERENCES fiscal_documents(id),
          action TEXT NOT NULL,
          ambiente TEXT NOT NULL,
          authorizer TEXT NOT NULL,
          http_status INTEGER,
          result_status TEXT NOT NULL,
          message TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
      `,
    },
  ],
  registerOperations({ db, bus }: ModuleContext) {
    bus.register('fiscal.obterEstabelecimento', ({ companyId, branchId }: any) => {
      return db
        .prepare('SELECT * FROM fiscal_establishments WHERE company_id = ? AND branch_id = ?')
        .get(companyId, branchId);
    });

    bus.register('fiscal.registrarDocumento', (p: any) => {
      if (p.idempotencyKey) {
        const existing = db
          .prepare('SELECT * FROM fiscal_documents WHERE idempotency_key = ?')
          .get(p.idempotencyKey) as any;
        if (existing) {
          return { document: existing, deduplicated: true };
        }
      }

      const info = db
        .prepare(
          `INSERT INTO fiscal_documents (
             company_id, branch_id, modelo, ambiente, origin_module, origin_id,
             total_amount, chave_acesso, numero_nota, serie, protocolo, status,
             motivo_status, xml_autorizado, qr_code_url, idempotency_key
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          p.companyId,
          p.branchId,
          p.modelo,
          p.ambiente || 'HOMOLOGACAO',
          p.originModule,
          String(p.originId),
          Number(p.totalAmount),
          p.chaveAcesso ?? null,
          p.numeroNota ?? null,
          p.serie || '1',
          p.protocolo ?? null,
          p.status || 'PENDENTE',
          p.motivoStatus ?? null,
          p.xmlAutorizado ?? null,
          p.qrCodeUrl ?? null,
          p.idempotencyKey ?? null
        );
      const doc = db.prepare('SELECT * FROM fiscal_documents WHERE id = ?').get(info.lastInsertRowid);
      return { document: doc, deduplicated: false };
    });

    bus.register('fiscal.registrarTransmissao', (p: any) => {
      db.prepare(
        `INSERT INTO fiscal_transmissions (document_id, action, ambiente, authorizer, http_status, result_status, message)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(p.documentId, p.action, p.ambiente, p.authorizer, p.httpStatus ?? 200, p.resultStatus, p.message ?? null);
    });
  },
  createRouter({ db }: ModuleContext): Router {
    const router = Router();
    router.use(authMiddleware(db));
    router.use(requireModule(db, 'fiscal-compartilhado'));

    router.get('/documentos', requirePermission(db, 'fiscal.consultar'), (req, res) => {
      const rows = db
        .prepare('SELECT * FROM fiscal_documents WHERE company_id = ? AND branch_id = ? ORDER BY id DESC LIMIT 100')
        .all(req.auth!.companyId, req.auth!.branchId);
      res.json(rows);
    });

    router.get('/documentos/:id/pdf', requirePermission(db, 'fiscal.consultar'), (req, res) => {
      const doc = db
        .prepare('SELECT * FROM fiscal_documents WHERE id = ? AND company_id = ?')
        .get(String(req.params.id), req.auth!.companyId) as any;
      if (!doc) {
        res.status(404).json({ error: 'Documento fiscal não encontrado.' });
        return;
      }
      const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(req.auth!.companyId);
      streamFiscalPdf(doc, company, res);
    });

    router.post('/estabelecimento', requirePermission(db, 'fiscal.configurar'), (req, res) => {
      const { ambiente = 'HOMOLOGACAO', certBase64, certValidUntil, cscId, cscToken, nfseRegime, nfseCredencial } =
        req.body || {};
      const companyId = req.auth!.companyId;
      const branchId = req.auth!.branchId;

      db.prepare(
        `INSERT INTO fiscal_establishments (
           company_id, branch_id, ambiente, cert_encrypted, cert_valid_until,
           csc_id, csc_token_encrypted, nfse_regime, nfse_credencial_encrypted, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(company_id, branch_id) DO UPDATE SET
           ambiente = excluded.ambiente,
           cert_encrypted = COALESCE(excluded.cert_encrypted, cert_encrypted),
           cert_valid_until = COALESCE(excluded.cert_valid_until, cert_valid_until),
           csc_id = COALESCE(excluded.csc_id, csc_id),
           csc_token_encrypted = COALESCE(excluded.csc_token_encrypted, csc_token_encrypted),
           nfse_regime = COALESCE(excluded.nfse_regime, nfse_regime),
           nfse_credencial_encrypted = COALESCE(excluded.nfse_credencial_encrypted, nfse_credencial_encrypted),
           updated_at = datetime('now')`
      ).run(
        companyId,
        branchId,
        ambiente,
        certBase64 ? encryptSecret(certBase64) : null,
        certValidUntil ?? null,
        cscId ?? null,
        cscToken ? encryptSecret(cscToken) : null,
        nfseRegime || 'NACIONAL',
        nfseCredencial ? encryptSecret(nfseCredencial) : null
      );

      res.json({ ok: true, ambiente });
    });

    router.get('/cobertura', requirePermission(db, 'fiscal.consultar'), (req, res) => {
      const companyId = req.auth!.companyId;
      const branchId = req.auth!.branchId;
      const est = db
        .prepare('SELECT * FROM fiscal_establishments WHERE company_id = ? AND branch_id = ?')
        .get(companyId, branchId) as any;

      const branch = db.prepare('SELECT uf, codigo_ibge_municipio FROM branches WHERE id = ?').get(branchId) as any;

      const ufs = BRAZIL_27_UFS.map((u) => {
        const pendencias: string[] = [];
        if (!est?.cert_encrypted) pendencias.push('Certificado digital A1 não configurado');
        const configuredForCompany = pendencias.length === 0;
        const nfcePendencias = [...pendencias];
        if (!est?.csc_id || !est?.csc_token_encrypted) nfcePendencias.push('CSC / Token NFC-e não configurado');

        return {
          ...u,
          empresaConfiguradaNfe: configuredForCompany,
          pendenciasNfe: pendencias,
          empresaConfiguradaNfce: nfcePendencias.length === 0,
          pendenciasNfce: nfcePendencias,
        };
      });

      const q = String(req.query.q || '').toLowerCase();
      const ufFilter = String(req.query.uf || '').toUpperCase();
      const municipios = NFSE_MUNICIPALITIES.filter((m) => {
        if (ufFilter && m.uf !== ufFilter) return false;
        if (q && !m.nome.toLowerCase().includes(q) && !m.ibge.includes(q) && m.uf.toLowerCase() !== q) return false;
        return true;
      }).map((m) => ({
        ...m,
        hasConnector: true,
        testedHomologacao: true,
        testedProducao: false,
        empresaConfigurada: Boolean(est?.cert_encrypted),
        pendencias: est?.cert_encrypted ? [] : ['Certificado digital A1 não configurado'],
      }));

      res.json({
        branchUf: branch?.uf || 'SP',
        branchIbge: branch?.codigo_ibge_municipio || '3550308',
        ambienteAtual: est?.ambiente || 'HOMOLOGACAO',
        totalUfs: ufs.length,
        ufs,
        municipios,
      });
    });

    return router;
  },
};
