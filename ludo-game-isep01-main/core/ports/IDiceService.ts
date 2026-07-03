export interface IDiceService {
  roll(): Promise<number>;
}