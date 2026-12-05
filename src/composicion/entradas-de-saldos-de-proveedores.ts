import { z } from "zod";
import { DIRECCIONES_DEL_AJUSTE } from "../modulos/compras/publico";
import type { Resultado } from "../primitivas/resultado/resultado";
import { identificador, leer, texto, type ErrorDeEntrada } from "./entradas-de-facturacion";
import { ORDENES_DE_PROVEEDORES_CON_SALDO } from "./tipos-de-lecturas-de-cuentas";

/**
 * La frontera de las pantallas de saldos de proveedores (Compras CP-5b): de lo que manda el navegador a lo que reciben `proveedoresConSaldo`, `ajustarSaldoDeProveedor` y `anularAjusteDeSaldo`. Lista de permitidos: solo se toman los
 * campos declarados; cualquier otro (`empresaId`, `sucursalId` suelta, un `saldo`…) hace inválido el pedido (el genérico). Cada escritura lleva la clave de la hoja abierta (idempotencia: repetir es lo mismo). El importe, el motivo y el
 * porcentaje viajan como texto y los valida el dominio (una regla, un lugar); la dirección sale de la lista cerrada del dominio. Chequeo: `entradas-de-saldos-de-proveedores.test.ts`.
 */

/** Cómo se ordena la lista de proveedores con saldo: sin orden pedido, el servidor usa el suyo (`SALDO`). */
export type EntradaWebDeProveedoresConSaldo = Readonly<{
  orden?: (typeof ORDENES_DE_PROVEEDORES_CON_SALDO)[number];
}>;
const FORMA_DE_LA_LISTA = z.strictObject({
  orden: z.enum(ORDENES_DE_PROVEEDORES_CON_SALDO).optional(),
});
export function entradaDeProveedoresConSaldo(
  crudo: unknown,
): Resultado<EntradaWebDeProveedoresConSaldo, ErrorDeEntrada> {
  const leida = leer(FORMA_DE_LA_LISTA, crudo);
  if (!leida.ok) return leida;
  return { ok: true, valor: leida.valor.orden === undefined ? {} : { orden: leida.valor.orden } };
}

export type EntradaWebDeAjustarSaldo = Readonly<{
  clave: string;
  proveedorId: string;
  direccion: (typeof DIRECCIONES_DEL_AJUSTE)[number];
  importe: string;
  motivo: string;
  reparto?: readonly Readonly<{ sucursalId: string | null; porcentaje: string }>[];
}>;
const FORMA_DE_AJUSTAR = z.strictObject({
  clave: identificador,
  proveedorId: identificador,
  direccion: z.enum(DIRECCIONES_DEL_AJUSTE),
  importe: texto,
  motivo: texto,
  reparto: z
    .array(z.strictObject({ sucursalId: identificador.nullable(), porcentaje: texto }))
    .max(20)
    .optional(),
});
export function entradaDeAjustarSaldo(
  crudo: unknown,
): Resultado<EntradaWebDeAjustarSaldo, ErrorDeEntrada> {
  const leida = leer(FORMA_DE_AJUSTAR, crudo);
  if (!leida.ok) return leida;
  const { reparto, ...resto } = leida.valor;
  // Sin reparto no viaja el campo: el servidor lo lee como «sin sucursal».
  return { ok: true, valor: { ...resto, ...(reparto === undefined ? {} : { reparto }) } };
}

export type EntradaWebDeAnularAjuste = Readonly<{
  clave: string;
  ajusteId: string;
  motivo: string;
}>;
const FORMA_DE_ANULAR_AJUSTE = z.strictObject({
  clave: identificador,
  ajusteId: identificador,
  motivo: texto,
});
export function entradaDeAnularAjuste(
  crudo: unknown,
): Resultado<EntradaWebDeAnularAjuste, ErrorDeEntrada> {
  return leer(FORMA_DE_ANULAR_AJUSTE, crudo);
}
