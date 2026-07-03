import { createServer, Server as HttpServer } from "http";
import { AddressInfo } from "net";
import { io as createClient, Socket } from "socket.io-client";
import { configureRealtimeServer } from "../src/adapters/in/realtime/configureRealtimeServer";

const connectClient = async (port: number): Promise<Socket> => {
  const socket = createClient(`http://127.0.0.1:${port}`, {
    transports: ["websocket"],
    forceNew: true,
    reconnection: false,
  });

  await waitForEvent(socket, "connection:ready");
  return socket;
};

const waitForEvent = <T = any>(
  socket: Socket,
  eventName: string,
  predicate: (payload: T) => boolean = () => true,
  timeoutMs = 1000,
): Promise<T> =>
  new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off(eventName, handler);
      reject(new Error(`Timed out waiting for ${eventName}`));
    }, timeoutMs);

    const handler = (payload: T) => {
      if (!predicate(payload)) {
        return;
      }
      clearTimeout(timeout);
      socket.off(eventName, handler);
      resolve(payload);
    };

    socket.on(eventName, handler);
  });

const expectNoEvent = (socket: Socket, eventName: string, timeoutMs = 150): Promise<void> =>
  new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off(eventName, handler);
      resolve();
    }, timeoutMs);

    const handler = (payload: unknown) => {
      clearTimeout(timeout);
      socket.off(eventName, handler);
      reject(new Error(`Unexpected ${eventName}: ${JSON.stringify(payload)}`));
    };

    socket.once(eventName, handler);
  });

const emitWithAck = <T = any>(socket: Socket, eventName: string, payload: unknown): Promise<T> =>
  new Promise((resolve) => socket.emit(eventName, payload, resolve));

describe("RT-030 realtime server integration", () => {
  let httpServer: HttpServer;
  let ioServer: ReturnType<typeof configureRealtimeServer>;
  let port: number;
  const clients: Socket[] = [];

  beforeEach(async () => {
    httpServer = createServer();
    ioServer = configureRealtimeServer(httpServer);

    await new Promise<void>((resolve) => {
      httpServer.listen(0, "127.0.0.1", resolve);
    });
    port = (httpServer.address() as AddressInfo).port;
  });

  afterEach(async () => {
    clients.forEach((client) => client.disconnect());
    clients.length = 0;
    await new Promise<void>((resolve) => ioServer.close(() => resolve()));
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  });

  it("delivers game room events only to clients joined to the same game", async () => {
    const playerOne = await connectClient(port);
    const playerTwo = await connectClient(port);
    const outsider = await connectClient(port);
    clients.push(playerOne, playerTwo, outsider);

    await emitWithAck(playerOne, "game:join", { gameId: "game-77", playerName: "Alice" });
    const playerOneSeesPlayerTwo = waitForEvent(playerOne, "game:event", (event: any) =>
      event.type === "PLAYER_JOINED" && event.playerName === "Bob",
    );
    const playerTwoSeesOwnJoin = waitForEvent(playerTwo, "game:event", (event: any) =>
      event.type === "PLAYER_JOINED" && event.playerName === "Bob",
    );
    const outsiderDoesNotReceiveGameEvent = expectNoEvent(outsider, "game:event");

    const ack = await emitWithAck(playerTwo, "game:join", { gameId: "game-77", playerName: "Bob" });

    expect(ack).toEqual({ ok: true, gameId: "game-77" });
    await expect(playerOneSeesPlayerTwo).resolves.toMatchObject({
      type: "PLAYER_JOINED",
      gameId: "game-77",
      playerName: "Bob",
    });
    await expect(playerTwoSeesOwnJoin).resolves.toMatchObject({
      type: "PLAYER_JOINED",
      gameId: "game-77",
      playerName: "Bob",
    });
    await outsiderDoesNotReceiveGameEvent;
  });

  it("delivers sanitized lobby chat only to joined lobby clients", async () => {
    const playerOne = await connectClient(port);
    const playerTwo = await connectClient(port);
    const outsider = await connectClient(port);
    clients.push(playerOne, playerTwo, outsider);

    await emitWithAck(playerOne, "lobby:join", { lobbyId: "lobby-9", playerName: "Alice" });
    await emitWithAck(playerTwo, "lobby:join", { lobbyId: "lobby-9", playerName: "Bob" });
    const playerOneSeesChat = waitForEvent(playerOne, "chat:message");
    const playerTwoSeesChat = waitForEvent(playerTwo, "chat:message");
    const outsiderDoesNotReceiveChat = expectNoEvent(outsider, "chat:message");

    const ack = await emitWithAck(playerOne, "chat:send", {
      lobbyId: "lobby-9",
      playerName: "Alice",
      message: "hello shit",
    });

    expect(ack).toMatchObject({
      ok: true,
      lobbyId: "lobby-9",
      message: {
        lobbyId: "lobby-9",
        playerName: "Alice",
        message: "hello ***",
      },
    });
    await expect(playerOneSeesChat).resolves.toMatchObject({ message: "hello ***" });
    await expect(playerTwoSeesChat).resolves.toMatchObject({ message: "hello ***" });
    await outsiderDoesNotReceiveChat;
  });
});
