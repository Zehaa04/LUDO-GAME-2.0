/**
 * Generates a random 5-character alphanumeric lobby code.
 * Uses uppercase letters (A-Z) and digits (0-9).
 * 
 * Example outputs: "A7K9B", "X7M9Q", "9Z8Y7"
 * Total combinations: 36^5 ≈ 60 million
 */
export function generateLobbyCode(): string {
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let result = '';
  for (let i = 0; i < 5; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}
