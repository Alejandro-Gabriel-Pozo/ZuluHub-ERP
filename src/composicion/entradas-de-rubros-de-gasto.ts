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
 * La frontera de la pantalla «Rubros de gasto» (Compras GS-1): de lo que manda el navegador a lo que reciben `crearRubroDeGasto` y `desactivarRubroDeGasto`. Lista de permitidos: solo se toman las claves
 * declaradas (`strictObject`); cualquier otra (`empresaId`, `creadoPor`, `activo`, `codigoContable`, …) hace inválido el pedido y no llega. El largo y el contenido válidos del nombre los decide la primitiva
 * dentro del caso de uso (acá solo la forma: que sea texto y no enorme); la empresa y quién actúa los pone el servidor. La pantalla no manda el código contable (el campo todavía no tiene texto aprobado).
 * Previene: que el navegador fije a nombre de quién se crea un rubro o a qué empresa pertenece, o lo desactive con una versión inventada. Chequeo: `entradas-de-rubros-de-gasto.test.ts`.
 */

export type EntradaWebDeCrearRubroDeGasto = Readonly<{ id: string; nombre: string }>;
export type EntradaWebDeDesactivarRubroDeGasto = Readonly<{
  rubroId: string;
  versionEsperada: number;
}>;

const formaDeCrear = z.strictObject({ id: identificador, nombre: texto });
const formaDeDesactivar = z.strictObject({ rubroId: identificador, versionEsperada: entero });

export function entradaDeCrearRubroDeGasto(
  crudo: unknown,
): Resultado<EntradaWebDeCrearRubroDeGasto, ErrorDeEntrada> {
  return leer(formaDeCrear, crudo);
}

export function entradaDeDesactivarRubroDeGasto(
  crudo: unknown,
): Resultado<EntradaWebDeDesactivarRubroDeGasto, ErrorDeEntrada> {
  return leer(formaDeDesactivar, crudo);
}
