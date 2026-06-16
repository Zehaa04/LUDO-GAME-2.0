declare module "@prisma/client-main" {
  export class PrismaClient {
    constructor(options?: unknown);
    game: any;
    $queryRawUnsafe: <T = unknown>(query: string, ...values: unknown[]) => Promise<T>;
    $executeRawUnsafe: (query: string, ...values: unknown[]) => Promise<unknown>;
    $disconnect: () => Promise<void>;
  }

  export const GameStatus: {
    readonly InProgress: "InProgress";
    readonly Completed: "Completed";
    readonly Cancelled: "Cancelled";
  };
}

declare module "@prisma/client-game" {
  export class PrismaClient {
    constructor(options?: unknown);
    gameState: any;
    gameEvent: any;
    $queryRawUnsafe: <T = unknown>(query: string, ...values: unknown[]) => Promise<T>;
    $executeRawUnsafe: (query: string, ...values: unknown[]) => Promise<unknown>;
    $disconnect: () => Promise<void>;
  }
}
