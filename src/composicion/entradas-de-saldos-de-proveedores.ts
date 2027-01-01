import { z } from "zod";
import { DIRECCIONES_DEL_AJUSTE, TIPOS_DE_CREDITO } from "../modulos/compras/publico";
import type { Resultado } from "../primitivas/resultado/resultado";
import { identificador, leer, texto, type ErrorDeEntrada } from "./entradas-de-facturacion-lectura";
import { ORDENES_DE_PROVEEDORES_CON_SALDO } from "./tipos-de-lecturas-de-cuentas";

/**
 * La frontera de las pantallas de saldos de proveedores (Compras CP-5b y CP-4a): de lo que manda el navegador a lo que reciben `proveedoresConSaldo`, `ajustarSaldoDeProveedor`, `anularAjusteDeSaldo`, `registrarReintegroDeProveedor` y `anularReintegro`. Lista de permitidos: solo se toman los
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

/** El saldo a favor que se recupera: de dónde sale (un pago a cuenta o una nota de crédito), cuál y qué asiento de ese origen. Lo elige la persona entre los que ofrece la lectura; el servidor vuelve a comprobar que sea reintegrable. */
export type CreditoElegidoDelReintegro = Readonly<{
  tipo: (typeof TIPOS_DE_CREDITO)[number];
  id: string;
  orden: number;
}>;
/**
 * «Recuperar saldo a favor» desde la pantalla: UN saldo y UN medio, del mismo importe (el servidor admite más: la pantalla ofrece lo simple). Con efectivo (CP-4b), la caja abierta a la que entra la plata y el motivo del
 * movimiento de caja (el rótulo aprobado «Reintegro del proveedor», que pone el servidor de la pantalla, no la persona); sin efectivo, ninguno de los dos.
 */
export type EntradaWebDeRegistrarReintegro = Readonly<{
  clave: string;
  proveedorId: string;
  fecha: string;
  medio: string;
  importe: string;
  credito: CreditoElegidoDelReintegro;
  motivo: string;
  cajaId?: string;
  motivoDeCaja?: string;
}>;
const FORMA_DE_REINTEGRAR = z.strictObject({
  clave: identificador,
  proveedorId: identificador,
  fecha: texto,
  medio: texto,
  importe: texto,
  credito: z.strictObject({
    tipo: z.enum(TIPOS_DE_CREDITO),
    id: identificador,
    orden: z.number().int().min(1).max(1000),
  }),
  motivo: texto,
  cajaId: identificador.optional(),
  motivoDeCaja: texto.optional(),
});
export function entradaDeRegistrarReintegro(
  crudo: unknown,
): Resultado<EntradaWebDeRegistrarReintegro, ErrorDeEntrada> {
  const leida = leer(FORMA_DE_REINTEGRAR, crudo);
  if (!leida.ok) return leida;
  // Lo que no viaja no se escribe como `undefined`: el servidor lo lee como «sin caja».
  const { cajaId, motivoDeCaja, ...resto } = leida.valor;
  return {
    ok: true,
    valor: {
      ...resto,
      ...(cajaId === undefined ? {} : { cajaId }),
      ...(motivoDeCaja === undefined ? {} : { motivoDeCaja }),
    },
  };
}

export type EntradaWebDeAnularReintegro = Readonly<{
  clave: string;
  reintegroId: string;
  motivo: string;
}>;
const FORMA_DE_ANULAR_REINTEGRO = z.strictObject({
  clave: identificador,
  reintegroId: identificador,
  motivo: texto,
});
export function entradaDeAnularReintegro(
  crudo: unknown,
): Resultado<EntradaWebDeAnularReintegro, ErrorDeEntrada> {
  return leer(FORMA_DE_ANULAR_REINTEGRO, crudo);
}
