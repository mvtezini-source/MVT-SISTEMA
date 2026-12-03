import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { DatabaseSync } from 'node:sqlite';

function getJwtSecret(): string {
  if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET é obrigatória em produção.');
  }
  return process.env.JWT_SECRET || 'mvt-sistema-jwt-secret-dev';
}

export function validateStrongPassword(password: string): string | null {
  if (password.length < 8) return 'A senha deve ter no mínimo 8 caracteres.';
  if (!/[A-Z]/.test(password)) return 'A senha deve conter ao menos uma letra maiúscula.';
  if (!/[0-9]/.test(password)) return 'A senha deve conter ao menos um número.';
  if (!/[^A-Za-z0-9]/.test(password)) return 'A senha deve conter ao menos um símbolo.';
  return null;
}

export interface AuthPayload {
  userId: number;
  email: string;
  name: string;
  companyId: number;
  branchId: number;
  isSuperAdmin: boolean;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthPayload;
    }
  }
}

export function signToken(payload: AuthPayload): string {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: '15m' });
}

export function authMiddleware(db: DatabaseSync) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const header = req.headers.authorization;
    const cookieToken = (req as any).cookies?.erp_token;
    const token = header && header.startsWith('Bearer ') ? header.slice(7) : cookieToken;
    if (!token) {
      res.status(401).json({ error: 'Token de autenticação ausente ou inválido.' });
      return;
    }

    try {
      const decoded = jwt.verify(token, getJwtSecret()) as AuthPayload;

      // Allow switching active company/branch via headers only if user has access
      const reqCompanyId = req.headers['x-company-id'] ? Number(req.headers['x-company-id']) : decoded.companyId;
      const reqBranchId = req.headers['x-branch-id'] ? Number(req.headers['x-branch-id']) : decoded.branchId;

      if (!decoded.isSuperAdmin) {
        const access = db
          .prepare(
            `SELECT 1 FROM user_branch_access
             WHERE user_id = ? AND company_id = ? AND (branch_id = ? OR branch_id IS NULL)`
          )
          .get(decoded.userId, reqCompanyId, reqBranchId);

        if (!access) {
          res.status(403).json({
            error: 'Acesso negado à empresa ou filial solicitada.',
            companyId: reqCompanyId,
            branchId: reqBranchId,
          });
          return;
        }
      }

      req.auth = {
        ...decoded,
        companyId: reqCompanyId,
        branchId: reqBranchId,
      };
      next();
    } catch {
      res.status(401).json({ error: 'Token expirado ou inválido.' });
    }
  };
}

export function isModuleActiveForBranch(
  db: DatabaseSync,
  moduleId: string,
  companyId: number,
  branchId?: number | null
): boolean {
  if (moduleId === 'admin') return true; // Núcleo administrativo sempre ativo

  const compMod = db
    .prepare('SELECT active FROM company_modules WHERE company_id = ? AND module_id = ?')
    .get(companyId, moduleId) as { active: number } | undefined;

  if (!compMod || compMod.active !== 1) {
    return false;
  }

  if (branchId != null) {
    const branchMod = db
      .prepare('SELECT active FROM branch_modules WHERE company_id = ? AND branch_id = ? AND module_id = ?')
      .get(companyId, branchId, moduleId) as { active: number } | undefined;

    if (branchMod && branchMod.active !== 1) {
      return false;
    }
  }

  return true;
}

export function requireModule(db: DatabaseSync, moduleId: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'Não autenticado.' });
      return;
    }
    if (!isModuleActiveForBranch(db, moduleId, req.auth.companyId, req.auth.branchId)) {
      res.status(403).json({
        error: `Módulo '${moduleId}' não está ativo para esta empresa/filial.`,
        moduleId,
        companyId: req.auth.companyId,
        branchId: req.auth.branchId,
      });
      return;
    }
    next();
  };
}

export function hasPermission(db: DatabaseSync, userId: number, companyId: number, permissionCode: string): boolean {
  const user = db.prepare('SELECT is_super_admin FROM users WHERE id = ?').get(userId) as
    | { is_super_admin: number }
    | undefined;
  if (user?.is_super_admin === 1) return true;

  const row = db
    .prepare(
      `SELECT 1 FROM user_roles ur
       JOIN role_permissions rp ON rp.role_id = ur.role_id
       WHERE ur.user_id = ? AND ur.company_id = ? AND rp.permission_code = ?`
    )
    .get(userId, companyId, permissionCode);

  return Boolean(row);
}

export function requirePermission(db: DatabaseSync, permissionCode: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'Não autenticado.' });
      return;
    }
    if (!hasPermission(db, req.auth.userId, req.auth.companyId, permissionCode)) {
      res.status(403).json({
        error: `Permissão negada: ${permissionCode}`,
        permission: permissionCode,
      });
      return;
    }
    next();
  };
}

export function verifyActionPassword(
  db: DatabaseSync,
  companyId: number,
  userId: number,
  permissionCode: string,
  password?: string
): { ok: boolean; error?: string } {
  if (!password) {
    return { ok: false, error: 'Senha do usuário autorizador é obrigatória para esta operação.' };
  }
  const user = db.prepare('SELECT id, password_hash, active FROM users WHERE id = ? AND active = 1').get(userId) as any;
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return { ok: false, error: 'Senha inválida para autorização da operação.' };
  }
  if (!hasPermission(db, userId, companyId, permissionCode)) {
    return { ok: false, error: `Usuário não possui a permissão necessária (${permissionCode}).` };
  }
  return { ok: true };
}

export function logAudit(
  db: DatabaseSync,
  params: {
    companyId: number;
    branchId?: number | null;
    userId?: number | null;
    moduleId: string;
    action: string;
    entity?: string;
    entityId?: string;
    details?: unknown;
  }
): void {
  db.prepare(
    `INSERT INTO audit_logs (company_id, branch_id, user_id, module_id, action, entity, entity_id, details_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.companyId,
    params.branchId ?? null,
    params.userId ?? null,
    params.moduleId,
    params.action,
    params.entity ?? null,
    params.entityId ?? null,
    params.details ? JSON.stringify(params.details) : null
  );
}
