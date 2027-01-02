import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { ClaveAccion } from "../../../capacidades/modulos/catalogo";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { huellaDeComando } from "../../../primitivas/libro/publico";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cotizarEnTx } from "../../tarifas/publico";
import { productoDeLaCortesia } from "./producto-de-la-cortesia";
import {
  esCero,
  nochesSinPrecio,
  repartirElTotal,
  sinNochesEnCero,
  mismasNoches,
  totalesPorNoche,
} from "../dominio/precio-pactado";
import { vigenteYProxima } from "../dominio/vigencia";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import type { DatosDelRenglon, Renglon } from "../persistencia/repositorio-de-precio";
import { dejarConstancia } from "./comun";
import type { TxDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { leerElPrecio, type PrecioLeido, type PrecioPedido } from "./leer-precio";
import { admitePonerPrecio, productosPropios, sumaProductos } from "./precio-tras-la-salida";
import { conElTipoVendido } from "./tipo-de-la-noche";

/**
 * Lo del precio pactado que se hace DENTRO de una transacción ya abierta y con la estadía tomada: lo usan los casos de uso del precio y el alta de la estadía y de la reserva (alta y precio
 * en una sola transacción). Lo que hacen los cambios de la estadía está en `precio-por-cambio.ts`.
 */

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export { leerElMotivo, leerElPrecio, leerLaCortesia } from "./leer-precio";
export type { PrecioLeido, PrecioPedido };

/**
 * El permiso que exige cada forma de pactar: al precio de la tarifa, recepción; escrito a mano, administración o gerencia; todo en cero (cortesía), solo el permiso de cortesía (dueño,
 * 22/12/2026). Si un total repartido deja algunas noches en cero y otras no, además del primero se exige el de cortesía (en `pactarEnTx`).
 */
export function accionDelPrecio(precio: PrecioLeido): ClaveAccion {
  if (precio.modo === "TARIFA") return "estadias.pactar_precio";
  return esCero(precio.total) ? "estadias.dar_cortesia" : "estadias.ajustar_precio";
}

export async function exigirElPermiso(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  accion: ClaveAccion,
) {
  return exigirAccion(reglas, accion, () => tx.autorizacion.delActor(contexto));
}

/**
 * El permiso del precio de un alta. El importe suelto (`importePactado`) es un precio escrito a mano: exige `estadias.ajustar_precio`, igual que escribirlo por noche (DEC-RES-058; recepción
 * pacta solo al precio de la tarifa). Sin precio ni importe, ninguno.
 */
export async function exigirElPermisoDelAlta(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  precio: PrecioLeido | null,
  importeSuelto: string | null,
) {
  if (precio !== null) return exigirElPermiso(tx, contexto, reglas, accionDelPrecio(precio));
  return importeSuelto === null
    ? ok(null)
    : exigirElPermiso(tx, contexto, reglas, "estadias.ajustar_precio");
}

export function huellaDelPacto(estadiaId: string, precio: PrecioLeido): string {
  return huellaDeComando(
    "PACTAR",
    precio.modo === "TARIFA"
      ? [
          estadiaId,
          precio.modo,
          precio.tarifaId,
          ...(precio.motivo === null ? [] : [precio.motivo]),
        ]
      : [
          estadiaId,
          precio.modo,
          precio.productoId,
          precio.total,
          precio.motivoDeCortesia,
          // Sin noche, la huella de siempre: un pacto anterior se reconoce igual.
          ...(precio.noche === null ? [] : [precio.noche]),
          ...(precio.motivo === null ? [] : [precio.motivo]),
        ],
    [],
  );
}

/** Los renglones de la tarifa para las noches pedidas. La cuenta la hace `tarifas` en esta misma transacción, con su propio guard (`tarifas.ver`). */
export async function renglonesDeLaTarifa(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  estadia: Estadia,
  tarifaId: string,
  noches: ReadonlySet<string>,
  /** Quien quiera saber por qué no cotiza: recibe el motivo de cada noche sin valor. */
  motivosSinValor?: Set<string>,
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
    armadoId: estadia.armadoId,
  });
  // Los errores que puede devolver la cotización (permiso, sucursal, tarifa pausada o ausente, persistencia) son parte del contrato de Reservas.
  if (!cotizada.ok) return err(cotizada.error as ErrorDeReservas | ErrorDePersistencia);
  if (cotizada.valor.estado === "SIN_VALOR") {
    for (const noche of cotizada.valor.noches) motivosSinValor?.add(noche.motivo);
    return err("SIN_VALOR");
  }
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
        tipoVendidoId: null,
        tarifaId,
        valorId: r.valorId,
        origenDelPrecio: r.origen,
        motivoDeCortesia: null,
        noDormidaPorPactoId: null,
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
 * A la tarifa, una noche que da cero no se pacta y queda sin precio (DEC-RES-090); si ninguna cobra, `CORTESIA_SIN_MOTIVO`.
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
  const vigentes = await tx.renglonesPactados.vigentes(contexto.empresaId, estadia.id);
  const admite = await admitePonerPrecio(tx, contexto, reglas, estadia, precio);
  if (!admite.ok) return admite;
  const sinPrecio = nochesSinPrecio(
    estadia.entrada as FechaCivil,
    estadia.salida as FechaCivil,
    vigentes.map((r) => r.noche),
  );
  // Con una noche pedida, solo esa y solo si es de ESTA estadía y está libre: ninguna otra se toca.
  const pedida = precio.modo === "MANUAL" ? precio.noche : null;
  const libres = pedida === null ? sinPrecio : sinPrecio.filter((n) => n === pedida);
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
    renglones = sinNochesEnCero(deLaTarifa.valor);
    if (renglones.length === 0) return err("CORTESIA_SIN_MOTIVO");
  } else {
    const reparto = repartirElTotal(precio.total, libres, precio.motivoDeCortesia);
    if (!reparto.ok) return reparto;
    if (!esCero(precio.total) && reparto.valor.some((n) => esCero(n.importe))) {
      const puede = await exigirElPermiso(tx, contexto, reglas, "estadias.dar_cortesia");
      if (!puede.ok) return puede;
    }
    const productoId =
      precio.productoId ?? (await productoDeLaCortesia(tx, contexto, estadia, vigentes));
    if (productoId === null) return err("TARIFA_NO_ENCONTRADA");
    renglones = reparto.valor.map((n) => ({
      noche: n.noche,
      productoId,
      clave: null,
      cantidad: 1,
      importe: n.importe,
      origen: "MANUAL" as const,
      tarifaId: null,
      valorId: null,
      origenDelPrecio: null,
      motivoDeCortesia: n.motivoDeCortesia,
      noDormidaPorPactoId: null,
      tipoVendidoId: null,
    }));
  }
  const propios = await productosPropios(tx, contexto, estadia);
  if (sumaProductos(propios, renglones)) return err("ESTADIA_CERRADA");
  // En la misma transacción que escribe: lo que se guarda es lo que la persona vio.
  if (precio.visto !== null && !mismasNoches(precio.visto, totalesPorNoche(renglones))) {
    return err("VERSION_DESACTUALIZADA");
  }
  const totalAntes = await tx.renglonesPactados.total(contexto.empresaId, estadia.id);
  const pactoId = await tx.renglonesPactados.insertarPacto(contexto.empresaId, {
    id: precio.id,
    sucursalId: estadia.sucursalId,
    estadiaId: estadia.id,
    tipo: "PACTAR",
    huella,
    motivo: precio.motivo,
    hechoPor: persona,
    hechoEn: contexto.ahora,
  });
  // El id ya existe y no es de esta empresa (la propia se miró arriba con la estadía tomada).
  if (pactoId === undefined) return err("CLAVE_REUTILIZADA");
  // Las noches con renglón son la única fuente del total: el importe suelto se vacía.
  await tx.renglonesPactados.quitarImporteSuelto(contexto.empresaId, estadia.id);
  await tx.renglonesPactados.insertarRenglones(
    contexto.empresaId,
    estadia,
    pactoId,
    await conElTipoVendido(tx, contexto, estadia.id, renglones),
  );
  await constanciaDePrecio(tx, contexto, persona, {
    accion: "PRECIO_PACTADO",
    pactoId,
    estadia,
    totalAntes,
  });
  return ok(await precioActual(tx, contexto, estadia.id, false));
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
  // Elegir una noche es para una estadía que ya existe; y en el alta el producto lo manda quien carga.
  const { noche, tarifaId, productoId } = entrada.precio;
  if (noche !== undefined || (tarifaId === undefined && productoId === undefined)) {
    return err("IDENTIFICADOR_INVALIDO");
  }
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
