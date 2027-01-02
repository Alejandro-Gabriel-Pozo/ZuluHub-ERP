import { z } from "zod";
import type { Resultado } from "../primitivas/resultado/resultado";
import {
  entero,
  identificador,
  leer,
  texto,
  type ErrorDeEntrada,
} from "./entradas-de-facturacion-lectura";

/** Lo que no es un número de una o dos cifras llega como «no es un número» y lo dice la regla de personas. */
const cantidad = texto.transform((v) => (/^\d{1,2}$/.test(v.trim()) ? parseInt(v, 10) : -1));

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
  adultos: cantidad,
  menores: cantidad,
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
