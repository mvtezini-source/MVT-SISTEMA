export type EventHandler<T = any, R = any> = (payload: T) => R;

export class InternalBus {
  private handlers = new Map<string, EventHandler>();

  register<T = any, R = any>(operation: string, handler: EventHandler<T, R>): void {
    this.handlers.set(operation, handler);
  }

  has(operation: string): boolean {
    return this.handlers.has(operation);
  }

  call<T = any, R = any>(operation: string, payload: T): R {
    const handler = this.handlers.get(operation);
    if (!handler) {
      throw new Error(`Operação interna não registrada ou módulo inativo: ${operation}`);
    }
    return handler(payload);
  }

  listOperations(): string[] {
    return Array.from(this.handlers.keys()).sort();
  }
}
