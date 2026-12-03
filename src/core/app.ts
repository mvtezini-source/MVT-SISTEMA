import express, { Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import path from 'node:path';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createDatabase, withTransaction } from './db';
import { InternalBus } from './event-bus';
import { ModuleRegistry } from './module-registry';

import { createAdminModule } from '../modules/01-admin';
import { clientesFornecedoresModule } from '../modules/02-clientes-fornecedores';
import { produtosServicosModule } from '../modules/03-produtos-servicos';
import { comprasModule } from '../modules/04-compras';
import { estoqueModule } from '../modules/05-estoque';
import { vendasPdvModule } from '../modules/06-vendas-pdv';
import { financeiroModule } from '../modules/07-financeiro';
import { caixaBancosModule } from '../modules/08-caixa-bancos';
import { tributacaoModule } from '../modules/09-tributacao';
import { fiscalCompartilhadoModule } from '../modules/10-fiscal-compartilhado';
import { nfeModule } from '../modules/11-nfe';
import { nfceModule } from '../modules/12-nfce';
import { nfseModule } from '../modules/13-nfse';
import { importacaoModule } from '../modules/14-importacao';
import { relatoriosModule } from '../modules/15-relatorios';

export interface ErpApp {
  app: Express;
  db: DatabaseSync;
  registry: ModuleRegistry;
  bus: InternalBus;
}

export function seedInitialData(db: DatabaseSync, registry: ModuleRegistry): void {
  const existing = db.prepare('SELECT id FROM companies LIMIT 1').get();
  if (existing) return;

  withTransaction(db, () => {
    const compInfo = db
      .prepare(
        `INSERT INTO companies (razao_social, nome_fantasia, cnpj, regime_tributario, uf, codigo_ibge_municipio)
         VALUES ('Empresa Modelo Ltda', 'MVT Demo', '12345678000199', 'SIMPLES_NACIONAL', 'SP', '3550308')`
      )
      .run();
    const companyId = Number(compInfo.lastInsertRowid);

    const branchInfo = db
      .prepare(
        `INSERT INTO branches (company_id, code, name, cnpj, uf, codigo_ibge_municipio, is_matriz)
         VALUES (?, '001', 'Matriz SP', '12345678000199', 'SP', '3550308', 1)`
      )
      .run(companyId);
    const branchId = Number(branchInfo.lastInsertRowid);

    const hash = bcrypt.hashSync('admin123', 8);
    const userInfo = db
      .prepare('INSERT INTO users (name, email, password_hash, is_super_admin) VALUES (?, ?, ?, 1)')
      .run('Administrador', 'admin@mvt.com.br', hash);
    const userId = Number(userInfo.lastInsertRowid);

    db.prepare('INSERT INTO user_branch_access (user_id, company_id, branch_id) VALUES (?, ?, ?)').run(
      userId,
      companyId,
      branchId
    );

    const roleInfo = db
      .prepare('INSERT INTO roles (company_id, name, description) VALUES (?, ?, ?)')
      .run(companyId, 'Administrador', 'Acesso total');
    const roleId = Number(roleInfo.lastInsertRowid);

    for (const mod of registry.getAll()) {
      db.prepare('INSERT INTO company_modules (company_id, module_id, active) VALUES (?, ?, 1)').run(
        companyId,
        mod.id
      );
      for (const perm of mod.permissions) {
        db.prepare('INSERT OR IGNORE INTO role_permissions (role_id, permission_code) VALUES (?, ?)').run(
          roleId,
          perm.code
        );
      }
    }

    db.prepare('INSERT INTO user_roles (user_id, company_id, role_id) VALUES (?, ?, ?)').run(
      userId,
      companyId,
      roleId
    );
  });
}

export function createErpApp(dbPath?: string): ErpApp {
  const db = createDatabase(dbPath);
  const bus = new InternalBus();
  const registry = new ModuleRegistry();

  registry.register(createAdminModule(registry));
  registry.register(clientesFornecedoresModule);
  registry.register(produtosServicosModule);
  registry.register(comprasModule);
  registry.register(estoqueModule);
  registry.register(vendasPdvModule);
  registry.register(financeiroModule);
  registry.register(caixaBancosModule);
  registry.register(tributacaoModule);
  registry.register(fiscalCompartilhadoModule);
  registry.register(nfeModule);
  registry.register(nfceModule);
  registry.register(nfseModule);
  registry.register(importacaoModule);
  registry.register(relatoriosModule);

  registry.runAllMigrations(db);
  registry.registerAllOperations({ db, bus });
  seedInitialData(db, registry);

  const app = express();
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors({ origin: process.env.ALLOWED_ORIGIN ? process.env.ALLOWED_ORIGIN.split(',') : true, credentials: true }));
  app.use(cookieParser());
  app.use(express.json({ limit: '10mb' }));

  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: process.env.NODE_ENV === 'test' ? 1000 : 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Muitas tentativas de login. Tente novamente em 15 minutos.' },
  });
  app.use('/api/auth/login', loginLimiter);

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', modules: registry.getAll().length });
  });

  const ctx = { db, bus };
  for (const mod of registry.getAll()) {
    const prefix = mod.id === 'admin' ? '/api' : `/api/${mod.id}`;
    app.use(prefix, mod.createRouter(ctx));
  }

  // Serve frontend static build if present
  const webDist = path.resolve(process.cwd(), 'web', 'dist');
  if (fs.existsSync(webDist)) {
    app.use(express.static(webDist));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(webDist, 'index.html'));
    });
  }

  return { app, db, registry, bus };
}
