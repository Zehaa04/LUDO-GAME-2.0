import { WSMessage, WSMessageType, GameState } from '../types/game.types';

/**
 * WebSocket Service
 * @remarks Echtzeit-Kommunikation mit Backend
 * !!!: Backend muss /ws Endpunkt mit JWT-Auth bereitstellen
 * !!!: Backend muss ROLL_DICE, MOVE_PAWN, JOIN_GAME verarbeiten
 */
const WS_URL = process.env.EXPO_PUBLIC_WS_URL || 'ws://localhost:3000/ws';

type MessageHandler = (data: any) => void;

class WebSocketService {
  private ws: WebSocket | null = null;
  private handlers: Map<string, MessageHandler[]> = new Map();
  private token: string | null = null;

  connect(token: string): Promise<void> {
    this.token = token;
    
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(WS_URL);
      
      this.ws.onopen = () => {
        this.send({ type: 'AUTH', token: this.token! });
        resolve();
      };
      
      this.ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          const handlers = this.handlers.get(msg.type) || [];
          handlers.forEach(h => h(msg));
        } catch {}
      };
      
      this.ws.onerror = () => reject(new Error('WS connection failed'));
      this.ws.onclose = () => setTimeout(() => this.connect(this.token!), 3000);
    });
  }

  send(message: WSMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    }
  }

  on(type: WSMessageType | string, handler: MessageHandler): () => void {
    if (!this.handlers.has(type)) this.handlers.set(type, []);
    this.handlers.get(type)!.push(handler);
    return () => {
      const handlers = this.handlers.get(type) || [];
      this.handlers.set(type, handlers.filter(h => h !== handler));
    };
  }

  disconnect(): void {
    this.ws?.close();
    this.ws = null;
  }
}

export const wsService = new WebSocketService();