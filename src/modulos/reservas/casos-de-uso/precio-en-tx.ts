import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { ClaveAccion } from "../../../capacidades/modulos/catalogo";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { huellaDeComando } from "../../../primitivas/libro/publico";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { motivoDePrecioDesdeTexto } from "../../../primitivas/texto/motivo-de-precio";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cotizarEnTx } from "../../tarifas/publico";
import { estaAbierta, importePactadoDeLaEstadia } from "../dominio/estadias";
import {
  nochesSinPrecio,
  renglonesFueraDeLasNoches,
  repartirElTotal,
} from "../dominio/precio-pactado";
import { vigenteYProxima } from "../dominio/vigencia";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import type {
  DatosDelRenglon,
  MotivoDeAnulacionDeRenglon,
  Renglon,
} from "../persistencia/repositorio-de-precio";
import { dejarConstancia, ES_UUID } from "./comun";
import type { TxDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";

/**
 * Lo del precio pactado que se hace DENTRO de una transacción ya abierta y con la estadía tomada: lo usan los casos de uso del precio, el alta de la estadía y de la reserva (alta y precio
 * en una sola transacción) y los cambios de la estadía que dejan noches sin efecto.
 */

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

/** Lo que manda la pantalla para pactar: una tarifa (el importe lo calcula el servidor) o un producto y un total escrito a mano. */
export type PrecioPedido = Readonly<{
  /** La clave de idempotencia de la operación (una por formulario abierto). */
  id: string;
  tarifaId?: string | undefined;
  productoId?: string | undefined;
  /** Texto decimal en pesos, para TODAS las noches sin precio. */
  total?: string | undefined;
  motivoDeCortesia?: string | null | undefined;
}>;

export type PrecioLeido =
  | Readonly<{ id: string; modo: "TARIFA"; tarifaId: string }>
  | Readonly<{
      id: string;
      modo: "MANUAL";
      productoId: string;
      total: string;
      motivoDeCortesia: string | null;
    }>;

/** Los motivos se validan una sola vez, al leer: sin espacios de más y de 1 a 200 caracteres. */
export function leerElMotivo(valor: unknown): Resultado<string, "MOTIVO_INVALIDO"> {
  if (typeof valor !== "string") return err("MOTIVO_INVALIDO");
  const motivo = motivoDePrecioDesdeTexto(valor);
  return motivo.ok ? ok(motivo.valor) : err("MOTIVO_INVALIDO");
}

/** El motivo de cortesía es opcional: sin dato es `null`. */
export function leerLaCortesia(valor: unknown): Resultado<string | null, "MOTIVO_INVALIDO"> {
  return valor === undefined || valor === null ? ok(null) : leerElMotivo(valor);
}

export function leerElPrecio(pedido: PrecioPedido): Resultado<PrecioLeido, ErrorDeReservas> {
  const { id, tarifaId, productoId, total } = pedido;
  if (typeof id !== "string" || !ES_UUID.test(id)) return err("IDENTIFICADOR_INVALIDO");
  const manual = productoId !== undefined || total !== undefined;
  if (tarifaId !== undefined) {
    if (manual || (pedido.motivoDeCortesia ?? null) !== null) return err("PRECIO_DOBLE");
    if (typeof tarifaId !== "string" || !ES_UUID.test(tarifaId))
      return err("IDENTIFICADOR_INVALIDO");
    return ok({ id: id.toLowerCase(), modo: "TARIFA", tarifaId: tarifaId.toLowerCase() });
  }
  if (typeof productoId !== "string" || !ES_UUID.test(productoId)) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  const canonico = importePactadoDeLaEstadia(total);
  if (!canonico.ok || canonico.valor === null) return err("IMPORTE_INVALIDO");
  const cortesia = leerLaCortesia(pedido.motivoDeCortesia);
  if (!cortesia.ok) return cortesia;
  return ok({
    id: id.toLowerCase(),
    modo: "MANUAL",
    productoId: productoId.toLowerCase(),
    total: canonico.valor,
    motivoDeCortesia: cortesia.valor,
  });
}

/** El permiso que exige cada forma de pactar: al precio de la tarifa, recepción; escrito a mano, administración o gerencia. */
export function accionDelPrecio(precio: PrecioLeido): ClaveAccion {
  return precio.modo === "TARIFA" ? "estadias.pactar_precio" : "estadias.ajustar_precio";
}

export async function exigirElPermiso(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  accion: ClaveAccion,
) {
  return exigirAccion(reglas, accion, () => tx.autorizacion.delActor(contexto));
}

/** El permiso del precio de un alta (ninguno si no pacta precio). */
export async function exigirElPermisoDelAlta(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  precio: PrecioLeido | null,
) {
  return precio === null
    ? ok(null)
    : exigirElPermiso(tx, contexto, reglas, accionDelPrecio(precio));
}

export function huellaDelPacto(estadiaId: string, precio: PrecioLeido): string {
  return huellaDeComando(
    "PACTAR",
    precio.modo === "TARIFA"
      ? [estadiaId, precio.modo, precio.tarifaId]
      : [estadiaId, precio.modo, precio.productoId, precio.total, precio.motivoDeCortesia],
    [],
  );
}

/** Los renglones de la tarifa para las noches pedidas. La cuenta la hace `tarifas` en esta misma transacción, con su propio guard (`tarifas.ver`). */
async function renglonesDeLaTarifa(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  estadia: Estadia,
  tarifaId: string,
  noches: ReadonlySet<string>,
): Promise<R<readonly DatosDelRenglon[]>> {
  const tarifa = await tx.tarifas.tarifaPorId(contexto.empresaId, tarifaId);
  if (tarifa === null || tarifa.sucursalId !== estadia.sucursalId) {
    return err("TARIFA_NO_ENCONTRADA");
  }
  const tipos = await tx.habitaciones.tipos(contexto.empresaId, estadia.habitacionId);
  const tipo = vigenteYProxima(tipos, estadia.entrada).vigente;
  if (tipo === null) return err("TIPO_NO_ENCONTRADO");
  const cotizada = await cotizarEnTx(tx, contexto, reglas, {
    tarifaId,
    categoriaId: tipo.tipoId,
    entrada: estadia.entrada,
    salida: estadia.salida,
    adultos: estadia.adultos,
    menores: estadia.menores,
  });
  // Los errores que puede devolver la cotización (permiso, sucursal, tarifa pausada o ausente, persistencia) son parte del contrato de Reservas.
  if (!cotizada.ok) return err(cotizada.error as ErrorDeReservas | ErrorDePersistencia);
  if (cotizada.valor.estado === "SIN_VALOR") return err("SIN_VALOR");
  return ok(
    cotizada.valor.cotizacion.renglones
      .filter((r) => noches.has(r.noche))
      .map((r) => ({
        noche: r.noche,
        productoId: r.productoId,
        clave: r.clave,
        cantidad: r.cantidad,
        importe: r.importe,
        origen: "TARIFA" as const,
        tarifaId,
        valorId: r.valorId,
        origenDelPrecio: r.origen,
        motivoDeCortesia: null,
      })),
  );
}

export type SalidaDePrecio = Readonly<{
  /** Los renglones vigentes de la estadía. */
  renglones: readonly Renglon[];
  /** Su suma (texto decimal); `null` si no queda ninguno. */
  total: string | null;
  yaEstaba: boolean;
}>;

export async function precioActual(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadiaId: string,
  yaEstaba: boolean,
): Promise<SalidaDePrecio> {
  return {
    renglones: await tx.renglonesPactados.vigentes(contexto.empresaId, estadiaId),
    total: await tx.renglonesPactados.total(contexto.empresaId, estadiaId),
    yaEstaba,
  };
}

/** La constancia de una operación de precio: el total de antes y el de después, y cuántas noches tienen precio. */
export async function constanciaDePrecio(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  persona: PersonaId,
  dato: Readonly<{
    accion: string;
    pactoId: string;
    estadia: Estadia;
    totalAntes: string | null;
    motivo?: string;
  }>,
): Promise<void> {
  const ahora = await precioActual(tx, contexto, dato.estadia.id, false);
  await dejarConstancia(tx, contexto, persona, {
    accion: dato.accion,
    entidad: "pacto_de_precio",
    entidadId: dato.pactoId,
    antes: { total: dato.totalAntes, importePactado: dato.estadia.importePactado },
    despues: {
      estadiaId: dato.estadia.id,
      sucursalId: dato.estadia.sucursalId,
      total: ahora.total,
      noches: new Set(ahora.renglones.map((r) => r.noche)).size,
      ...(dato.motivo === undefined ? {} : { motivo: dato.motivo }),
    },
  });
}

/**
 * Pactar el precio de las noches de la estadía que todavía no lo tienen. La estadía llega tomada `FOR UPDATE` (o recién creada en esta transacción) y con su sucursal en el alcance. Repetir
 * la misma clave con el mismo pedido no escribe ni audita; con otro pedido, `CLAVE_REUTILIZADA`.
 */
export async function pactarEnTx(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  persona: PersonaId,
  estadia: Estadia,
  precio: PrecioLeido,
): Promise<R<SalidaDePrecio>> {
  const huella = huellaDelPacto(estadia.id, precio);
  const previo = await tx.renglonesPactados.pactoPorId(contexto.empresaId, precio.id);
  if (previo !== null) {
    return previo.huella === huella
      ? ok(await precioActual(tx, contexto, estadia.id, true))
      : err("CLAVE_REUTILIZADA");
  }
  if (!estaAbierta(estadia.estado)) return err("ESTADIA_CERRADA");
  const vigentes = await tx.renglonesPactados.vigentes(contexto.empresaId, estadia.id);
  const libres = nochesSinPrecio(
    estadia.entrada as FechaCivil,
    estadia.salida as FechaCivil,
    vigentes.map((r) => r.noche),
  );
  if (libres.length === 0) return err("SIN_NOCHES_SIN_PRECIO");
  let renglones: readonly DatosDelRenglon[];
  if (precio.modo === "TARIFA") {
    const deLaTarifa = await renglonesDeLaTarifa(
      tx,
      contexto,
      reglas,
      estadia,
      precio.tarifaId,
      new Set(libres),
    );
    if (!deLaTarifa.ok) return deLaTarifa;
    renglones = deLaTarifa.valor;
  } else {
    const reparto = repartirElTotal(precio.total, libres, precio.motivoDeCortesia !== null);
    if (!reparto.ok) return reparto;
    renglones = reparto.valor.map((n) => ({
      noche: n.noche,
      productoId: precio.productoId,
      clave: null,
      cantidad: 1,
      importe: n.importe,
      origen: "MANUAL" as const,
      tarifaId: null,
      valorId: null,
      origenDelPrecio: null,
      motivoDeCortesia: precio.motivoDeCortesia,
    }));
  }
  const totalAntes = await tx.renglonesPactados.total(contexto.empresaId, estadia.id);
  const pactoId = await tx.renglonesPactados.insertarPacto(contexto.empresaId, {
    id: precio.id,
    sucursalId: estadia.sucursalId,
    estadiaId: estadia.id,
    tipo: "PACTAR",
    huella,
    motivo: null,
    hechoPor: persona,
    hechoEn: contexto.ahora,
  });
  // El id ya existe y no es de esta empresa (la propia se miró arriba con la estadía tomada).
  if (pactoId === undefined) return err("CLAVE_REUTILIZADA");
  // Las noches con renglón son la única fuente del total: el importe suelto se vacía.
  await tx.renglonesPactados.quitarImporteSuelto(contexto.empresaId, estadia.id);
  await tx.renglonesPactados.insertarRenglones(contexto.empresaId, estadia, pactoId, renglones);
  await constanciaDePrecio(tx, contexto, persona, {
    accion: "PRECIO_PACTADO",
    pactoId,
    estadia,
    totalAntes,
  });
  return ok(await precioActual(tx, contexto, estadia.id, false));
}

/**
 * Los renglones que un cambio de la estadía deja sin efecto (noches que ya no están, o toda la estadía cancelada) se anulan en la MISMA transacción. No pide permiso de precio: es parte del
 * cambio que ya autorizó el guard del caso de uso. `quedan` es el rango de noches que sigue vigente, o `null` si no queda ninguna.
 */
export async function anularPorCambio(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  persona: PersonaId,
  estadia: Estadia,
  quedan: Readonly<{ entrada: string; salida: string }> | null,
  motivo: MotivoDeAnulacionDeRenglon,
): Promise<void> {
  const vigentes = await tx.renglonesPactados.vigentes(contexto.empresaId, estadia.id);
  const sobran =
    quedan === null ? vigentes : renglonesFueraDeLasNoches(vigentes, quedan.entrada, quedan.salida);
  if (sobran.length === 0) return;
  const ids = sobran.map((r) => r.id);
  const totalAntes = await tx.renglonesPactados.total(contexto.empresaId, estadia.id);
  const pactoId = await tx.renglonesPactados.insertarPacto(contexto.empresaId, {
    sucursalId: estadia.sucursalId,
    estadiaId: estadia.id,
    tipo: "POR_CAMBIO_DE_ESTADIA",
    huella: huellaDeComando("POR_CAMBIO_DE_ESTADIA", [estadia.id, motivo], [ids]),
    motivo: null,
    hechoPor: persona,
    hechoEn: contexto.ahora,
  });
  // El id lo pone la base: no puede chocar; si no escribió, es un estado imposible y no se confirma nada.
  if (pactoId === undefined) throw new Error("el pacto del cambio de la estadía no se escribió");
  const anulados = await tx.renglonesPactados.anular(contexto.empresaId, estadia.id, ids, {
    pactoId,
    motivo,
  });
  // Con la estadía tomada FOR UPDATE nadie anuló entre medio.
  if (anulados !== ids.length)
    throw new Error("los renglones no se pudieron anular estando tomados");
  await constanciaDePrecio(tx, contexto, persona, {
    accion: "PRECIO_ANULADO_POR_CAMBIO_DE_ESTADIA",
    pactoId,
    estadia,
    totalAntes,
    motivo,
  });
}

/** El precio de un alta: sin él, `null`; con él, bien formado y sin un importe suelto al lado (una sola fuente del total). */
export function leerElPrecioDelAlta(
  entrada: Readonly<{
    precio?: PrecioPedido | undefined;
    importePactado?: string | null | undefined;
  }>,
): Resultado<PrecioLeido | null, ErrorDeReservas> {
  if (entrada.precio === undefined) return ok(null);
  if ((entrada.importePactado ?? null) !== null) return err("PRECIO_DOBLE");
  return leerElPrecio(entrada.precio);
}

/** Al repetir un alta con precio: ese pacto tiene que ser el de esta estadía con ese pedido. */
export async function esElMismoPrecio(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadiaId: string,
  precio: PrecioLeido | null,
): Promise<boolean> {
  if (precio === null) return true;
  const pacto = await tx.renglonesPactados.pactoPorId(contexto.empresaId, precio.id);
  return pacto !== null && pacto.huella === huellaDelPacto(estadiaId, precio);
}
