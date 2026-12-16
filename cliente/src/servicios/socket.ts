import { io, Socket } from "socket.io-client";

let instanciaSocket: Socket | null = null;

export function obtenerSocket(): Socket {
  if (!instanciaSocket) {
    instanciaSocket = io({
      transports: ["websocket"],
      withCredentials: true,
      autoConnect: false,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });
  }
  return instanciaSocket;
}

export function conectarSocket(): Socket {
  const socket = obtenerSocket();
  if (!socket.connected) {
    socket.connect();
  }
  return socket;
}

export function desconectarSocket(): void {
  if (instanciaSocket) {
    instanciaSocket.disconnect();
    instanciaSocket = null;
  }
}
