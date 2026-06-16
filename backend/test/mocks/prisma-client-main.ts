export class PrismaClient {}

export const GameStatus = {
  InProgress: "InProgress",
  Completed: "Completed",
  Cancelled: "Cancelled",
} as const;
