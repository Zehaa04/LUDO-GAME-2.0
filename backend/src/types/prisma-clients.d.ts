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

  export const GameFormat: {
    readonly Individual: "Individual";
    readonly OneVOne: "OneVOne";
    readonly OneVTeam: "OneVTeam";
    readonly TeamVTeam: "TeamVTeam";
    readonly OneVAI: "OneVAI";
    readonly OneVAITeam: "OneVAITeam";
    readonly TeamVAITeam: "TeamVAITeam";
  };
  export type GameFormat = (typeof GameFormat)[keyof typeof GameFormat];

  export const Mode: {
    readonly Offline: "Offline";
    readonly Online: "Online";
  };
  export type Mode = (typeof Mode)[keyof typeof Mode];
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
