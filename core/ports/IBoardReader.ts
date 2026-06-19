import { Figure }      from "../models/Figure";
import { Tile }        from "../models/Tile";
import { PlayerColor } from "../models/types";

export interface IBoardReader {
  getTile(tileId: string):                           Tile | undefined;
  getOccupants(tileId: string):                      Figure[];
  stepsToFinish(tileId: string, color: PlayerColor): number;
  getEntryTileId(color: PlayerColor):                string;
  getAllActiveFigures():                             Figure[];
  computeDestination(fromTileId: string, steps: number, color: PlayerColor): string | null;
  getTrackIndex(tileId: string):                     number | null;
}