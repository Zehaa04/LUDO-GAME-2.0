/**
 * Ludo Board Layout - 15x15 Grid
 * @remarks Farbige Laufbahnen, Startfelder, Home-Bereiche
 */
export type CellType =
  | 'empty' | 'path' | 'center'
  | 'redHome' | 'greenHome' | 'yellowHome' | 'blueHome'
  | 'redLane' | 'greenLane' | 'yellowLane' | 'blueLane'
  | 'redStart' | 'greenStart' | 'yellowStart' | 'blueStart';

export interface BoardCell {
  type: CellType;
  color?: string;
  avatar?: string;
  isStar?: boolean;
}

const grid: BoardCell[][] = Array(15).fill(null).map(() =>
  Array(15).fill(null).map(() => ({ type: 'empty' }))
);

// HOME areas (4x4 per corner)
for (let r = 0; r <= 5; r++) {
  for (let c = 0; c <= 5; c++) grid[r][c] = { type: 'redHome', color: 'RED' };
  for (let c = 9; c <= 14; c++) grid[r][c] = { type: 'greenHome', color: 'GREEN' };
}
for (let r = 9; r <= 14; r++) {
  for (let c = 0; c <= 5; c++) grid[r][c] = { type: 'yellowHome', color: 'YELLOW' };
  for (let c = 9; c <= 14; c++) grid[r][c] = { type: 'blueHome', color: 'BLUE' };
}

// Avatars in homes
grid[1][1] = { type: 'redHome', color: 'RED', avatar: 'FOX' };
grid[1][4] = { type: 'redHome', color: 'RED', avatar: 'FOX' };
grid[4][1] = { type: 'redHome', color: 'RED', avatar: 'FOX' };
grid[4][4] = { type: 'redHome', color: 'RED', avatar: 'FOX' };
grid[1][10] = { type: 'greenHome', color: 'GREEN', avatar: 'TURTLE' };
grid[1][13] = { type: 'greenHome', color: 'GREEN', avatar: 'TURTLE' };
grid[4][10] = { type: 'greenHome', color: 'GREEN', avatar: 'TURTLE' };
grid[4][13] = { type: 'greenHome', color: 'GREEN', avatar: 'TURTLE' };
grid[10][1] = { type: 'yellowHome', color: 'YELLOW', avatar: 'HARE' };
grid[10][4] = { type: 'yellowHome', color: 'YELLOW', avatar: 'HARE' };
grid[13][1] = { type: 'yellowHome', color: 'YELLOW', avatar: 'HARE' };
grid[13][4] = { type: 'yellowHome', color: 'YELLOW', avatar: 'HARE' };
grid[10][10] = { type: 'blueHome', color: 'BLUE', avatar: 'OWL' };
grid[10][13] = { type: 'blueHome', color: 'BLUE', avatar: 'OWL' };
grid[13][10] = { type: 'blueHome', color: 'BLUE', avatar: 'OWL' };
grid[13][13] = { type: 'blueHome', color: 'BLUE', avatar: 'OWL' };

// Path and start positions
grid[6][0] = { type: 'redStart', color: 'RED' };
grid[0][8] = { type: 'greenStart', color: 'GREEN' };
grid[14][8] = { type: 'yellowStart', color: 'YELLOW' };
grid[8][14] = { type: 'blueStart', color: 'BLUE' };

// Star fields
grid[6][1] = { type: 'path', isStar: true };
grid[6][4] = { type: 'path', isStar: true };
grid[6][10] = { type: 'path', isStar: true };
grid[1][8] = { type: 'path', isStar: true };
grid[8][4] = { type: 'path', isStar: true };
grid[8][10] = { type: 'path', isStar: true };
grid[14][7] = { type: 'path', isStar: true };
grid[8][14] = { type: 'path', isStar: true };

// Colored lanes (5 cells each)
for (let i = 1; i <= 5; i++) grid[7][i] = { type: 'redLane', color: 'RED' };
for (let i = 1; i <= 5; i++) grid[i][7] = { type: 'greenLane', color: 'GREEN' };
for (let i = 9; i <= 13; i++) grid[7][i] = { type: 'blueLane', color: 'BLUE' };
for (let i = 9; i <= 13; i++) grid[i][7] = { type: 'yellowLane', color: 'YELLOW' };

// Center
grid[7][7] = { type: 'center' };

export const BOARD_LAYOUT = grid;
export default BOARD_LAYOUT;