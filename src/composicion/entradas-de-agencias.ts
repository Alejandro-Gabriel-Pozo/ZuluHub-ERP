import { z } from "zod";
import type { Resultado } from "../primitivas/resultado/resultado";
import {
  entero,
  identificador,
  leer,
  texto,
  type ErrorDeEntrada,
} from "./entradas-de-facturacion-lectura";

/**
 * La frontera de las pantallas de Agencias: de lo que manda el navegador a lo que reciben sus casos de uso. Lista de permitidos (`strictObject`): una clave de más (`empresaId`, `porcentaje` al liquidar, …)
 * invalida el pedido. La forma del porcentaje, del importe y del motivo la decide el caso de uso; la empresa y quién actúa los pone el servidor.
 */
const booleano = z.boolean();

const alta = z.strictObject({ id: identificador, parteId: identificador, porcentaje: texto });
const cambio = z.strictObject({
  id: identificador,
  version: entero,
  porcentaje: texto,
  activa: booleano,
});
const poner = z.strictObject({
  agenciaId: identificador,
  estadiaId: identificador,
  todaLaReserva: booleano,
});
const quitar = z.strictObject({ estadiaId: identificador, todaLaReserva: booleano });
const liquidar = z.strictObject({
  id: identificador,
  agenciaId: identificador,
  sucursalId: identificador,
  estadiaIds: z.array(identificador).max(1000),
  calculadoVisto: texto,
  importe: texto,
  motivo: texto.nullable(),
});
const anular = z.strictObject({ id: identificador, motivo: texto });

type Leida<S extends z.ZodType> = Resultado<z.output<S>, ErrorDeEntrada>;
export const entradaDeAlta = (crudo: unknown): Leida<typeof alta> => leer(alta, crudo);
export const entradaDeCambio = (crudo: unknown): Leida<typeof cambio> => leer(cambio, crudo);
export const entradaDePoner = (crudo: unknown): Leida<typeof poner> => leer(poner, crudo);
export const entradaDeQuitar = (crudo: unknown): Leida<typeof quitar> => leer(quitar, crudo);
export const entradaDeLiquidar = (crudo: unknown): Leida<typeof liquidar> => leer(liquidar, crudo);
export const entradaDeAnular = (crudo: unknown): Leida<typeof anular> => leer(anular, crudo);
