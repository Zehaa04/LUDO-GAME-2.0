import { MoveRequest, MoveResponse } from "../models/Move";


export interface IMoveExecutor {
  
  executeMove(request: MoveRequest): Promise<MoveResponse>;
}
