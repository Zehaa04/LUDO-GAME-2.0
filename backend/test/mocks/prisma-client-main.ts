export class PrismaClient {}

export const GameStatus = {
  InProgress: "InProgress",
  Completed: "Completed",
  Cancelled: "Cancelled",
} as const;

export const GameFormat = {
  Individual: "Individual",
  OneVOne: "OneVOne",
  OneVTeam: "OneVTeam",
  TeamVTeam: "TeamVTeam",
  OneVAI: "OneVAI",
  OneVAITeam: "OneVAITeam",
  TeamVAITeam: "TeamVAITeam",
} as const;

export const Mode = {
  Offline: "Offline",
  Online: "Online",
} as const;
