import { Router } from 'express';
import { ErpModule, ModuleContext } from '../../core/module-registry';
import { authMiddleware, requireModule, requirePermission } from '../../core/auth';

export const clientesFornecedoresModule: ErpModule = {
  id: 'clientes-fornecedores',
  name: 'Clientes e Fornecedores',
  version: '1.0.0',
  description: 'Cadastro unificado de pessoas físicas e jurídicas (clientes e fornecedores), endereços, contatos e histórico.',
  dependencies: ['admin'],
  permissions: [
    { code: 'parceiros.consultar', description: 'Consultar clientes e fornecedores' },
    { code: 'parceiros.gerenciar', description: 'Criar e editar clientes e fornecedores' },
  ],
  menuEntries: [
    { id: 'parceiros', label: 'Clientes e Fornecedores', path: '/parceiros', icon: 'Contact', order: 20 },
  ],
  migrations: [
    {
      id: '001_partners',
      sql: `
        CREATE TABLE IF NOT EXISTS partners (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          company_id INTEGER NOT NULL,
          external_code TEXT,
          tipo_pessoa TEXT NOT NULL CHECK (tipo_pessoa IN ('PF', 'PJ')),
          nome_razao TEXT NOT NULL,
          nome_fantasia TEXT,
          cpf_cnpj TEXT NOT NULL,
          inscricao_estadual TEXT,
          inscricao_municipal TEXT,
          is_cliente INTEGER NOT NULL DEFAULT 1,
          is_fornecedor INTEGER NOT NULL DEFAULT 0,
          email TEXT,
          telefone TEXT,
          cep TEXT,
          logradouro TEXT,
          numero TEXT,
          bairro TEXT,
          cidade TEXT,
          uf TEXT,
          codigo_ibge_municipio TEXT,
          active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE(company_id, cpf_cnpj)
        );
      `,
    },
  ],
  registerOperations({ db, bus }: ModuleContext) {
    bus.register('parceiros.buscarPorDocumento', ({ companyId, cpfCnpj }: { companyId: number; cpfCnpj: string }) => {
      return db
        .prepare('SELECT * FROM partners WHERE company_id = ? AND cpf_cnpj = ?')
        .get(companyId, cpfCnpj);
    });

    bus.register('parceiros.criarOuAtualizar', (data: any) => {
      const existing = db
        .prepare('SELECT id FROM partners WHERE company_id = ? AND cpf_cnpj = ?')
        .get(data.companyId, data.cpfCnpj) as { id: number } | undefined;

      if (existing) {
        db.prepare(
          `UPDATE partners SET
             nome_razao = COALESCE(?, nome_razao),
             is_cliente = MAX(is_cliente, ?),
             is_fornecedor = MAX(is_fornecedor, ?),
             email = COALESCE(?, email),
             telefone = COALESCE(?, telefone),
             external_code = COALESCE(?, external_code)
           WHERE id = ?`
        ).run(
          data.nomeRazao,
          data.isCliente ? 1 : 0,
          data.isFornecedor ? 1 : 0,
          data.email ?? null,
          data.telefone ?? null,
          data.externalCode ?? null,
          existing.id
        );
        return { id: existing.id, action: 'updated' };
      }

      const info = db
        .prepare(
          `INSERT INTO partners (
             company_id, external_code, tipo_pessoa, nome_razao, nome_fantasia,
             cpf_cnpj, inscricao_estadual, inscricao_municipal, is_cliente, is_fornecedor,
             email, telefone, cep, logradouro, numero, bairro, cidade, uf, codigo_ibge_municipio
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          data.companyId,
          data.externalCode ?? null,
          data.tipoPessoa || (String(data.cpfCnpj).replace(/\D/g, '').length > 11 ? 'PJ' : 'PF'),
          data.nomeRazao,
          data.nomeFantasia ?? null,
          data.cpfCnpj,
          data.inscricaoEstadual ?? null,
          data.inscricaoMunicipal ?? null,
          data.isCliente !== false ? 1 : 0,
          data.isFornecedor ? 1 : 0,
          data.email ?? null,
          data.telefone ?? null,
          data.cep ?? null,
          data.logradouro ?? null,
          data.numero ?? null,
          data.bairro ?? null,
          data.cidade ?? null,
          data.uf ?? null,
          data.codigoIbgeMunicipio ?? null
        );
      return { id: Number(info.lastInsertRowid), action: 'created' };
    });
  },
  createRouter({ db }: ModuleContext): Router {
    const router = Router();
    router.use(authMiddleware(db));
    router.use(requireModule(db, 'clientes-fornecedores'));

    router.get('/', requirePermission(db, 'parceiros.consultar'), (req, res) => {
      const { tipo, q } = req.query;
      let sql = 'SELECT * FROM partners WHERE company_id = ?';
      const params: any[] = [req.auth!.companyId];
      if (tipo === 'cliente') sql += ' AND is_cliente = 1';
      if (tipo === 'fornecedor') sql += ' AND is_fornecedor = 1';
      if (q) {
        sql += ' AND (nome_razao LIKE ? OR cpf_cnpj LIKE ?)';
        params.push(`%${q}%`, `%${q}%`);
      }
      sql += ' ORDER BY id DESC';
      res.json(db.prepare(sql).all(...params));
    });

    router.post('/', requirePermission(db, 'parceiros.gerenciar'), (req, res) => {
      const d = req.body || {};
      if (!d.nome_razao || !d.cpf_cnpj) {
        res.status(400).json({ error: 'Nome/Razão Social e CPF/CNPJ são obrigatórios.' });
        return;
      }
      const info = db
        .prepare(
          `INSERT INTO partners (
             company_id, external_code, tipo_pessoa, nome_razao, nome_fantasia,
             cpf_cnpj, inscricao_estadual, inscricao_municipal, is_cliente, is_fornecedor,
             email, telefone, cep, logradouro, numero, bairro, cidade, uf, codigo_ibge_municipio
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          req.auth!.companyId,
          d.external_code ?? null,
          d.tipo_pessoa || (String(d.cpf_cnpj).replace(/\D/g, '').length > 11 ? 'PJ' : 'PF'),
          d.nome_razao,
          d.nome_fantasia ?? null,
          d.cpf_cnpj,
          d.inscricao_estadual ?? null,
          d.inscricao_municipal ?? null,
          d.is_cliente !== false ? 1 : 0,
          d.is_fornecedor ? 1 : 0,
          d.email ?? null,
          d.telefone ?? null,
          d.cep ?? null,
          d.logradouro ?? null,
          d.numero ?? null,
          d.bairro ?? null,
          d.cidade ?? null,
          d.uf ?? null,
          d.codigo_ibge_municipio ?? null
        );
      res.status(201).json({ id: Number(info.lastInsertRowid) });
    });

    return router;
  },
};
