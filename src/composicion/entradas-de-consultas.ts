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
 * La frontera de las pantallas de Consultas: lista de permitidos (`strictObject`), así una clave de más (`empresaId`,
 * `estado`, …) invalida el pedido. La forma de cada dato la decide el dominio; la empresa y quién actúa, el servidor.
 */
const cargar = z.strictObject({
  id: identificador,
  sucursalId: identificador,
  nombre: texto,
  telefono: texto,
  email: texto,
  entrada: texto,
  salida: texto,
  adultos: entero,
  menores: entero,
  mensaje: texto,
});
const cambiar = z.strictObject({ consultaId: identificador, version: entero });
const descartar = z.strictObject({ consultaId: identificador, version: entero, motivo: texto });
const cliente = z.strictObject({ consultaId: identificador, eleccion: texto.optional() });

type Leida<S extends z.ZodType> = Resultado<z.output<S>, ErrorDeEntrada>;
export const entradaDeCargar = (crudo: unknown): Leida<typeof cargar> => leer(cargar, crudo);
export const entradaDeAtender = (crudo: unknown): Leida<typeof cambiar> => leer(cambiar, crudo);
export const entradaDeDescartar = (crudo: unknown): Leida<typeof descartar> =>
  leer(descartar, crudo);
export const entradaDeCliente = (crudo: unknown): Leida<typeof cliente> => leer(cliente, crudo);
