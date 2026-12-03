import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { ErpModule, ModuleContext, ModuleRegistry, PendingIssue } from '../../core/module-registry';
import {
  authMiddleware,
  isModuleActiveForBranch,
  logAudit,
  requirePermission,
  signToken,
  validateStrongPassword,
} from '../../core/auth';
import { withTransaction } from '../../core/db';

export function createAdminModule(registry: ModuleRegistry): ErpModule {
  return {
    id: 'admin',
    name: 'Administração e Acessos',
    version: '1.0.0',
    description: 'Empresas, filiais, usuários, perfis, permissões, parâmetros, auditoria e Central de Módulos.',
    dependencies: [],
    permissions: [
      { code: 'admin.empresas.gerenciar', description: 'Gerenciar empresas e filiais' },
      { code: 'admin.usuarios.gerenciar', description: 'Gerenciar usuários e perfis' },
      { code: 'admin.modulos.gerenciar', description: 'Ativar, desativar e configurar módulos' },
      { code: 'admin.auditoria.consultar', description: 'Consultar logs de auditoria' },
    ],
    menuEntries: [
      { id: 'central-modulos', label: 'Central de Módulos', path: '/modulos', icon: 'Blocks', order: 90 },
      { id: 'admin-empresas', label: 'Empresas e Filiais', path: '/admin/empresas', icon: 'Building2', order: 91 },
      { id: 'admin-usuarios', label: 'Usuários e Perfis', path: '/admin/usuarios', icon: 'Users', order: 92 },
      { id: 'admin-auditoria', label: 'Auditoria', path: '/admin/auditoria', icon: 'ShieldCheck', order: 93 },
    ],
    migrations: [
      {
        id: '001_admin_core',
        sql: `
          CREATE TABLE IF NOT EXISTS companies (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            razao_social TEXT NOT NULL,
            nome_fantasia TEXT NOT NULL,
            cnpj TEXT NOT NULL UNIQUE,
            regime_tributario TEXT NOT NULL DEFAULT 'SIMPLES_NACIONAL',
            uf TEXT NOT NULL DEFAULT 'SP',
            codigo_ibge_municipio TEXT NOT NULL DEFAULT '3550308',
            active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          );

          CREATE TABLE IF NOT EXISTS branches (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            company_id INTEGER NOT NULL REFERENCES companies(id),
            code TEXT NOT NULL,
            name TEXT NOT NULL,
            cnpj TEXT NOT NULL,
            uf TEXT NOT NULL DEFAULT 'SP',
            codigo_ibge_municipio TEXT NOT NULL DEFAULT '3550308',
            is_matriz INTEGER NOT NULL DEFAULT 0,
            active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            UNIQUE(company_id, code)
          );

          CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            is_super_admin INTEGER NOT NULL DEFAULT 0,
            active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          );

          CREATE TABLE IF NOT EXISTS user_branch_access (
            user_id INTEGER NOT NULL REFERENCES users(id),
            company_id INTEGER NOT NULL REFERENCES companies(id),
            branch_id INTEGER REFERENCES branches(id),
            PRIMARY KEY (user_id, company_id, branch_id)
          );

          CREATE TABLE IF NOT EXISTS roles (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            company_id INTEGER NOT NULL REFERENCES companies(id),
            name TEXT NOT NULL,
            description TEXT,
            UNIQUE(company_id, name)
          );

          CREATE TABLE IF NOT EXISTS role_permissions (
            role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
            permission_code TEXT NOT NULL,
            PRIMARY KEY (role_id, permission_code)
          );

          CREATE TABLE IF NOT EXISTS user_roles (
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            company_id INTEGER NOT NULL REFERENCES companies(id),
            role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
            PRIMARY KEY (user_id, company_id, role_id)
          );

          CREATE TABLE IF NOT EXISTS company_modules (
            company_id INTEGER NOT NULL REFERENCES companies(id),
            module_id TEXT NOT NULL,
            active INTEGER NOT NULL DEFAULT 1,
            updated_at TEXT NOT NULL DEFAULT (datetime('now')),
            PRIMARY KEY (company_id, module_id)
          );

          CREATE TABLE IF NOT EXISTS branch_modules (
            company_id INTEGER NOT NULL REFERENCES companies(id),
            branch_id INTEGER NOT NULL REFERENCES branches(id),
            module_id TEXT NOT NULL,
            active INTEGER NOT NULL DEFAULT 1,
            PRIMARY KEY (company_id, branch_id, module_id)
          );

          CREATE TABLE IF NOT EXISTS establishment_params (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            company_id INTEGER NOT NULL REFERENCES companies(id),
            branch_id INTEGER NOT NULL REFERENCES branches(id),
            param_key TEXT NOT NULL,
            param_value TEXT NOT NULL,
            UNIQUE(company_id, branch_id, param_key)
          );

          CREATE TABLE IF NOT EXISTS audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            company_id INTEGER NOT NULL,
            branch_id INTEGER,
            user_id INTEGER,
            module_id TEXT NOT NULL,
            action TEXT NOT NULL,
            entity TEXT,
            entity_id TEXT,
            details_json TEXT,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          );
        `,
      },
      {
        id: '002_security_hardening',
        sql: `
          CREATE TRIGGER IF NOT EXISTS prevent_audit_update
          BEFORE UPDATE ON audit_logs
          BEGIN
            SELECT RAISE(ABORT, 'audit_logs é imutável: UPDATE não permitido.');
          END;

          CREATE TRIGGER IF NOT EXISTS prevent_audit_delete
          BEFORE DELETE ON audit_logs
          BEGIN
            SELECT RAISE(ABORT, 'audit_logs é imutável: DELETE não permitido.');
          END;
        `,
      },
    ],
    createRouter(ctx: ModuleContext): Router {
      const router = Router();
      const { db } = ctx;

      // Public login
      router.post('/auth/login', (req, res) => {
        const { email, password } = req.body || {};
        if (!email || !password) {
          res.status(400).json({ error: 'E-mail e senha são obrigatórios.' });
          return;
        }
        const user = db.prepare('SELECT * FROM users WHERE email = ? AND active = 1').get(email) as any;
        if (!user || !bcrypt.compareSync(password, user.password_hash)) {
          logAudit(db, {
            companyId: 1,
            moduleId: 'admin',
            action: 'LOGIN_FALHA',
            entity: 'user',
            details: { email },
          });
          res.status(401).json({ error: 'Credenciais inválidas.' });
          return;
        }

        const access = db
          .prepare('SELECT company_id, branch_id FROM user_branch_access WHERE user_id = ? LIMIT 1')
          .get(user.id) as { company_id: number; branch_id: number | null } | undefined;

        const companyId = access?.company_id ?? 1;
        let branchId = access?.branch_id ?? null;
        if (!branchId) {
          const b = db.prepare('SELECT id FROM branches WHERE company_id = ? ORDER BY is_matriz DESC, id ASC LIMIT 1').get(companyId) as { id: number } | undefined;
          branchId = b?.id ?? 1;
        }

        const token = signToken({
          userId: user.id,
          email: user.email,
          name: user.name,
          companyId,
          branchId,
          isSuperAdmin: user.is_super_admin === 1,
        });

        logAudit(db, {
          companyId,
          branchId,
          userId: user.id,
          moduleId: 'admin',
          action: 'LOGIN',
          entity: 'user',
          entityId: String(user.id),
          details: { email: user.email },
        });

        res.cookie('erp_token', token, {
          httpOnly: true,
          sameSite: 'strict',
          secure: process.env.NODE_ENV === 'production',
          maxAge: 15 * 60 * 1000,
        });

        res.json({
          token,
          user: { id: user.id, name: user.name, email: user.email, isSuperAdmin: user.is_super_admin === 1 },
          companyId,
          branchId,
        });
      });

      router.post('/auth/logout', (_req, res) => {
        res.clearCookie('erp_token');
        res.json({ ok: true });
      });

      // Protected routes below
      router.use(authMiddleware(db));

      router.get('/auth/me', (req, res) => {
        const auth = req.auth!;
        const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(auth.companyId);
        const branch = db.prepare('SELECT * FROM branches WHERE id = ?').get(auth.branchId);
        const branches = auth.isSuperAdmin
          ? db.prepare('SELECT * FROM branches WHERE company_id = ?').all(auth.companyId)
          : db
              .prepare(
                `SELECT b.* FROM branches b
                 JOIN user_branch_access uba ON uba.company_id = b.company_id AND (uba.branch_id = b.id OR uba.branch_id IS NULL)
                 WHERE uba.user_id = ? AND b.company_id = ?`
              )
              .all(auth.userId, auth.companyId);

        const activeModules = registry
          .getAll()
          .filter((m) => isModuleActiveForBranch(db, m.id, auth.companyId, auth.branchId))
          .map((m) => ({
            id: m.id,
            name: m.name,
            version: m.version,
            menuEntries: m.menuEntries,
          }));

        res.json({
          user: auth,
          company,
          branch,
          branches,
          activeModules,
        });
      });

      // Companies & Branches
      router.get('/companies', (_req, res) => {
        const rows = db.prepare('SELECT * FROM companies ORDER BY id').all();
        res.json(rows);
      });

      router.post('/companies', requirePermission(db, 'admin.empresas.gerenciar'), (req, res) => {
        const { razao_social, nome_fantasia, cnpj, regime_tributario, uf, codigo_ibge_municipio } = req.body || {};
        if (!razao_social || !nome_fantasia || !cnpj) {
          res.status(400).json({ error: 'Razão social, nome fantasia e CNPJ são obrigatórios.' });
          return;
        }
        const result = withTransaction(db, () => {
          const info = db
            .prepare(
              `INSERT INTO companies (razao_social, nome_fantasia, cnpj, regime_tributario, uf, codigo_ibge_municipio)
               VALUES (?, ?, ?, ?, ?, ?)`
            )
            .run(
              razao_social,
              nome_fantasia,
              cnpj,
              regime_tributario || 'SIMPLES_NACIONAL',
              uf || 'SP',
              codigo_ibge_municipio || '3550308'
            );
          const companyId = Number(info.lastInsertRowid);
          db.prepare(
            `INSERT INTO branches (company_id, code, name, cnpj, uf, codigo_ibge_municipio, is_matriz)
             VALUES (?, '001', 'Matriz', ?, ?, ?, 1)`
          ).run(companyId, cnpj, uf || 'SP', codigo_ibge_municipio || '3550308');
          db.prepare('INSERT INTO company_modules (company_id, module_id, active) VALUES (?, ?, 1)').run(
            companyId,
            'admin'
          );
          return companyId;
        });
        res.status(201).json({ id: result });
      });

      router.get('/branches', (req, res) => {
        const rows = db.prepare('SELECT * FROM branches WHERE company_id = ? ORDER BY id').all(req.auth!.companyId);
        res.json(rows);
      });

      router.post('/branches', requirePermission(db, 'admin.empresas.gerenciar'), (req, res) => {
        const { code, name, cnpj, uf, codigo_ibge_municipio } = req.body || {};
        if (!code || !name || !cnpj) {
          res.status(400).json({ error: 'Código, nome e CNPJ da filial são obrigatórios.' });
          return;
        }
        const info = db
          .prepare(
            `INSERT INTO branches (company_id, code, name, cnpj, uf, codigo_ibge_municipio)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(req.auth!.companyId, code, name, cnpj, uf || 'SP', codigo_ibge_municipio || '3550308');
        res.status(201).json({ id: Number(info.lastInsertRowid) });
      });

      // Users & Roles
      router.get('/users', requirePermission(db, 'admin.usuarios.gerenciar'), (req, res) => {
        const users = db.prepare('SELECT id, name, email, is_super_admin, active, created_at FROM users').all();
        res.json(users);
      });

      router.post('/users', requirePermission(db, 'admin.usuarios.gerenciar'), (req, res) => {
        const { name, email, password, branchIds, roleId } = req.body || {};
        if (!name || !email || !password) {
          res.status(400).json({ error: 'Nome, e-mail e senha são obrigatórios.' });
          return;
        }
        if (process.env.NODE_ENV !== 'test') {
          const pwdErr = validateStrongPassword(password);
          if (pwdErr) {
            res.status(400).json({ error: pwdErr });
            return;
          }
        }
        const hash = bcrypt.hashSync(password, 8);
        const userId = withTransaction(db, () => {
          const info = db
            .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
            .run(name, email, hash);
          const uid = Number(info.lastInsertRowid);
          const branches: number[] = Array.isArray(branchIds) && branchIds.length > 0 ? branchIds : [req.auth!.branchId];
          for (const bid of branches) {
            db.prepare('INSERT INTO user_branch_access (user_id, company_id, branch_id) VALUES (?, ?, ?)').run(
              uid,
              req.auth!.companyId,
              bid
            );
          }
          if (roleId) {
            db.prepare('INSERT INTO user_roles (user_id, company_id, role_id) VALUES (?, ?, ?)').run(
              uid,
              req.auth!.companyId,
              roleId
            );
          }
          return uid;
        });
        res.status(201).json({ id: userId });
      });

      router.get('/roles', requirePermission(db, 'admin.usuarios.gerenciar'), (req, res) => {
        const roles = db.prepare('SELECT * FROM roles WHERE company_id = ?').all(req.auth!.companyId) as any[];
        const withPerms = roles.map((r) => {
          const perms = db
            .prepare('SELECT permission_code FROM role_permissions WHERE role_id = ?')
            .all(r.id) as { permission_code: string }[];
          return { ...r, permissions: perms.map((p) => p.permission_code) };
        });
        res.json(withPerms);
      });

      router.get('/permissions', requirePermission(db, 'admin.usuarios.gerenciar'), (_req, res) => {
        const allPerms = registry.getAll().flatMap((m) =>
          m.permissions.map((p) => ({
            moduleId: m.id,
            moduleName: m.name,
            code: p.code,
            description: p.description,
          }))
        );
        res.json(allPerms);
      });

      router.post('/roles', requirePermission(db, 'admin.usuarios.gerenciar'), (req, res) => {
        const { name, description, permissions = [] } = req.body || {};
        if (!name) {
          res.status(400).json({ error: 'Nome do perfil é obrigatório.' });
          return;
        }
        const roleId = withTransaction(db, () => {
          const info = db
            .prepare('INSERT INTO roles (company_id, name, description) VALUES (?, ?, ?)')
            .run(req.auth!.companyId, name, description ?? null);
          const rid = Number(info.lastInsertRowid);
          for (const code of permissions) {
            db.prepare('INSERT OR IGNORE INTO role_permissions (role_id, permission_code) VALUES (?, ?)').run(rid, code);
          }
          logAudit(db, {
            companyId: req.auth!.companyId,
            branchId: req.auth!.branchId,
            userId: req.auth!.userId,
            moduleId: 'admin',
            action: 'CRIAR_PERFIL',
            entity: 'role',
            entityId: String(rid),
            details: { name, permissions },
          });
          return rid;
        });
        res.status(201).json({ id: roleId });
      });

      router.put('/roles/:id/permissions', requirePermission(db, 'admin.usuarios.gerenciar'), (req, res) => {
        const roleId = Number(req.params.id);
        const { permissions = [] } = req.body || {};
        withTransaction(db, () => {
          db.prepare('DELETE FROM role_permissions WHERE role_id = ?').run(roleId);
          for (const code of permissions) {
            db.prepare('INSERT OR IGNORE INTO role_permissions (role_id, permission_code) VALUES (?, ?)').run(roleId, code);
          }
          logAudit(db, {
            companyId: req.auth!.companyId,
            branchId: req.auth!.branchId,
            userId: req.auth!.userId,
            moduleId: 'admin',
            action: 'ATUALIZAR_PERMISSOES_PERFIL',
            entity: 'role',
            entityId: String(roleId),
            details: { permissions },
          });
        });
        res.json({ ok: true });
      });

      // Audit logs
      router.get('/audit', requirePermission(db, 'admin.auditoria.consultar'), (req, res) => {
        const logs = db
          .prepare('SELECT * FROM audit_logs WHERE company_id = ? ORDER BY id DESC LIMIT 100')
          .all(req.auth!.companyId);
        res.json(logs);
      });

      // Central de Módulos
      router.get('/modules', (req, res) => {
        const companyId = req.auth!.companyId;
        const branches = db.prepare('SELECT id, code, name FROM branches WHERE company_id = ?').all(companyId) as any[];
        const compMods = db
          .prepare('SELECT module_id, active FROM company_modules WHERE company_id = ?')
          .all(companyId) as { module_id: string; active: number }[];
        const compMap = new Map(compMods.map((r) => [r.module_id, r.active === 1]));

        const branchMods = db
          .prepare('SELECT branch_id, module_id, active FROM branch_modules WHERE company_id = ?')
          .all(companyId) as { branch_id: number; module_id: string; active: number }[];

        const list = registry.getAll().map((m) => {
          const active = m.id === 'admin' ? true : Boolean(compMap.get(m.id));
          const branchConfig = branches.map((b) => {
            const bm = branchMods.find((x) => x.branch_id === b.id && x.module_id === m.id);
            return {
              branchId: b.id,
              code: b.code,
              name: b.name,
              active: active && (bm ? bm.active === 1 : true),
            };
          });

          return {
            id: m.id,
            name: m.name,
            version: m.version,
            description: m.description,
            dependencies: m.dependencies,
            dependents: registry.getDependents(m.id).map((d) => d.id),
            permissions: m.permissions,
            menuEntries: m.menuEntries,
            active,
            branches: branchConfig,
          };
        });

        res.json(list);
      });

      router.post('/modules/:id/activate', requirePermission(db, 'admin.modulos.gerenciar'), (req, res) => {
        const moduleId = String(req.params.id);
        const mod = registry.get(moduleId);
        if (!mod) {
          res.status(404).json({ error: `Módulo '${moduleId}' não encontrado.` });
          return;
        }
        const companyId = req.auth!.companyId;
        const { activateDependencies = false, branchIds } = req.body || {};

        const missingDeps = mod.dependencies.filter((depId) => !isModuleActiveForBranch(db, depId, companyId, null));

        if (missingDeps.length > 0 && !activateDependencies) {
          res.status(409).json({
            error: 'O módulo possui dependências inativas.',
            moduleId,
            missingDependencies: missingDeps.map((d) => ({
              id: d,
              name: registry.get(d)?.name || d,
            })),
          });
          return;
        }

        const toActivate = activateDependencies ? [...missingDeps, moduleId] : [moduleId];
        withTransaction(db, () => {
          for (const id of toActivate) {
            db.prepare(
              `INSERT INTO company_modules (company_id, module_id, active, updated_at)
               VALUES (?, ?, 1, datetime('now'))
               ON CONFLICT(company_id, module_id) DO UPDATE SET active = 1, updated_at = datetime('now')`
            ).run(companyId, id);

            if (Array.isArray(branchIds)) {
              const allBranches = db.prepare('SELECT id FROM branches WHERE company_id = ?').all(companyId) as { id: number }[];
              for (const b of allBranches) {
                const activeVal = branchIds.includes(b.id) ? 1 : 0;
                db.prepare(
                  `INSERT INTO branch_modules (company_id, branch_id, module_id, active)
                   VALUES (?, ?, ?, ?)
                   ON CONFLICT(company_id, branch_id, module_id) DO UPDATE SET active = ?`
                ).run(companyId, b.id, id, activeVal, activeVal);
              }
            }
          }
          logAudit(db, {
            companyId,
            branchId: req.auth!.branchId,
            userId: req.auth!.userId,
            moduleId: 'admin',
            action: 'ATIVAR_MODULO',
            entity: 'module',
            entityId: moduleId,
            details: { activated: toActivate, branchIds },
          });
        });

        res.json({ activated: toActivate });
      });

      router.post('/modules/:id/deactivate', requirePermission(db, 'admin.modulos.gerenciar'), (req, res) => {
        const moduleId = String(req.params.id);
        if (moduleId === 'admin') {
          res.status(400).json({ error: 'O módulo de Administração não pode ser desativado.' });
          return;
        }
        const mod = registry.get(moduleId);
        if (!mod) {
          res.status(404).json({ error: `Módulo '${moduleId}' não encontrado.` });
          return;
        }
        const companyId = req.auth!.companyId;
        const branchId = req.body?.branchId ? Number(req.body.branchId) : null;

        // Check active dependents
        const activeDependents = registry
          .getDependents(moduleId)
          .filter((d) => isModuleActiveForBranch(db, d.id, companyId, branchId));

        const pendencies: PendingIssue[] = mod.checkDeactivation ? mod.checkDeactivation(ctx, companyId, branchId) : [];

        if (activeDependents.length > 0 || pendencies.length > 0) {
          res.status(409).json({
            error: 'Não é possível desativar o módulo enquanto houver dependentes ativos ou pendências.',
            moduleId,
            activeDependents: activeDependents.map((d) => ({ id: d.id, name: d.name })),
            pendencies,
            note: 'Os dados históricos e o acesso de consulta permanecem preservados.',
          });
          return;
        }

        withTransaction(db, () => {
          if (branchId) {
            db.prepare(
              `INSERT INTO branch_modules (company_id, branch_id, module_id, active)
               VALUES (?, ?, ?, 0)
               ON CONFLICT(company_id, branch_id, module_id) DO UPDATE SET active = 0`
            ).run(companyId, branchId, moduleId);
          } else {
            db.prepare('UPDATE company_modules SET active = 0, updated_at = datetime(\'now\') WHERE company_id = ? AND module_id = ?').run(
              companyId,
              moduleId
            );
          }
          logAudit(db, {
            companyId,
            branchId: branchId ?? req.auth!.branchId,
            userId: req.auth!.userId,
            moduleId: 'admin',
            action: 'DESATIVAR_MODULO',
            entity: 'module',
            entityId: moduleId,
            details: { branchId },
          });
        });

        res.json({
          deactivated: moduleId,
          branchId,
          dataPreserved: true,
        });
      });

      return router;
    },
  };
}
