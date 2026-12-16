import http from "node:http";
import { crearApp } from "./app.js";
import { configurarSockets } from "./tiempoReal/sockets.js";

const puerto = Number(process.env.PORT) || 3001;
const app = crearApp();
const servidorHttp = http.createServer(app);

configurarSockets(servidorHttp);

servidorHttp.listen(puerto, () => {
  console.log(`Servidor Kanban escuchando en http://localhost:${puerto}`);
});
