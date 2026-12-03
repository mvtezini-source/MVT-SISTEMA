import { Router } from 'express';
import { DatabaseSync } from 'node:sqlite';
import { Migration, runModuleMigrations } from './db';
import { InternalBus } from './event-bus';

export interface MenuEntry {
  id: string;
  label: string;
  path: string;
  icon?: string;
  order: number;
  quickAction?: boolean;
}

export interface PermissionDef {
  code: string;
  description: string;
}

export interface PendingIssue {
  code: string;
  message: string;
  resolution: string;
}

export interface ModuleContext {
  db: DatabaseSync;
  bus: InternalBus;
}

export interface ErpModule {
  id: string;
  name: string;
  version: string;
  description: string;
  dependencies: string[];
  permissions: PermissionDef[];
  menuEntries: MenuEntry[];
  migrations: Migration[];
  registerOperations?: (ctx: ModuleContext) => void;
  createRouter: (ctx: ModuleContext) => Router;
  checkDeactivation?: (
    ctx: ModuleContext,
    companyId: number,
    branchId?: number | null
  ) => PendingIssue[];
}

export class ModuleRegistry {
  private modules = new Map<string, ErpModule>();

  register(mod: ErpModule): void {
    if (this.modules.has(mod.id)) {
      throw new Error(`Módulo duplicado no registro: ${mod.id}`);
    }
    this.modules.set(mod.id, mod);
  }

  get(id: string): ErpModule | undefined {
    return this.modules.get(id);
  }

  getAll(): ErpModule[] {
    return Array.from(this.modules.values());
  }

  getDependents(moduleId: string): ErpModule[] {
    return this.getAll().filter((m) => m.dependencies.includes(moduleId));
  }

  runAllMigrations(db: DatabaseSync): void {
    for (const mod of this.getAll()) {
      runModuleMigrations(db, mod.id, mod.migrations);
    }
  }

  registerAllOperations(ctx: ModuleContext): void {
    for (const mod of this.getAll()) {
      if (mod.registerOperations) {
        mod.registerOperations(ctx);
      }
    }
  }
}
