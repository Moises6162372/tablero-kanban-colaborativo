import { DatosTarjeta } from "../componentes/Columna";

export interface DatosColumna {
  id: string;
  nombre: string;
  tarjetas: DatosTarjeta[];
}

export const columnasIniciales: DatosColumna[] = [
  {
    id: "pendiente",
    nombre: "Pendiente",
    tarjetas: [
      {
        id: "tarjeta-1",
        titulo: "Conseguir una PC moderna y ultra potente",
        descripcion: "Para jugar GTA 6 cuando salga para PC",
      },
    ],
  },
  {
    id: "en-proceso",
    nombre: "En proceso",
    tarjetas: [
      {
        id: "tarjeta-2",
        titulo: "Trabajo de Eurus (yo)",
        descripcion: "Hacer un portafolio.",
      },
    ],
  },
  {
    id: "terminado",
    nombre: "Terminado",
    tarjetas: [
      {
        id: "tarjeta-3",
        titulo: "Eurus",
        descripcion: "Salir a andar en bicicleta",
      },
    ],
  },
];
