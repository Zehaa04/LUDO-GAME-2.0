import { IDiceService } from "../../ports/IDiceService";

export class DiceHttpAdapter implements IDiceService {

  constructor(private readonly serviceUrl: string) {}

  async roll(): Promise<number> {
    // TODO: replace URL once microservice endpoint is confirmed
    const response = await fetch(`${this.serviceUrl}/api/v1/dice/roll`);

    if(!response.ok){
      throw new Error(
        `Dice service error: ${response.status} ${response.statusText}
      `);
    }

    const data     = await response.json() as {value: number};
    return data.value;
  }
}