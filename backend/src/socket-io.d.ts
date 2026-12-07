declare module 'socket.io' {
  import type { Server as HttpServer } from 'http';
  export class Server {
    constructor(server?: HttpServer, options?: Record<string, unknown>);
    on(event: 'connection', handler: (socket: { emit(event: string, data: unknown): void }) => void): this;
  }
}
