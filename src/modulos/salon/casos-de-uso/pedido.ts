import type { ContextoOperativo } from "../../../contexto/contexto";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  anularCuentaEnTx,
  abrirCuentaEnTx,
  agregarLineaDeConjuntoEnTx,
  agregarLineaEnTx,
  autorizacionDeCortesia,
  autorizacionDePrecioAbierto,
  cuentaAbiertaPorAncla,
  cuentaPorId,
  lineasDeCuenta,
  type EntradaDeAgregarLinea,
  type EntradaDeAgregarLineaDeConjunto,
  type SalidaDeAgregarLinea,
} from "../../ventas/publico";
import { notaDeCocinaDesdeTexto } from "../../../primitivas/texto/nota-de-cocina";
import { registrarLineaDeComandaEnTx } from "../../comandas/publico";
import { comensalesDeCuenta, excedeLasSillas } from "../dominio/capacidad";
import { armarComando, exigirAlcance, exigirUuid } from "./comun";
import type { DependenciasDeSalon, TxDeSalon } from "./contrato";
import {
  ANCLA_DE_MESA,
  claseDeCuenta,
  rotuloDeMesa,
  exigirCuentaUsable,
  MOTIVO_MESA_LIBERADA,
} from "./cuenta-de-mesa";
import type { ErrorDeSalon } from "./errores";
import { ocupacionParaAuditar, vistaDeLaOcupacion, type OcupacionVista } from "./ocupacion";
import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import { DECLARACIONES } from "./declaraciones";

type R<S> = Resultado<S, ErrorDeSalon>;

export type EntradaDeTomarPedido = Readonly<{
  /** Lo manda la pantalla: es la clave de idempotencia del alta de la cuenta. */
  cuentaId: string;
  mesaId: string;
  /** Cuántos comensales se sentaron: obligatorio y sin valor por defecto (dueño, 02/12/2026). Si la mesa ya tenía cuenta, la del primero manda y esto no se escribe. */
  comensales: number;
  /** Solo si se nombra uno (la pantalla de la mesa no lo manda: el departamento sale del producto). Ver `EntradaDeAbrirCuenta.departamentoId`. */
  departamentoId?: string | undefined;
}>;
export type SalidaDeTomarPedido = OcupacionVista &
  Readonly<{ cuentaId: string; yaExistia: boolean }>;

export type EntradaDeAgregarAlPedido = EntradaDeAgregarLinea &
  Readonly<{
    salida?: "AHORA" | "DESPUES" | undefined;
    /** La nota libre para la cocina («sin cebolla», SAL-G); no cambia precio, stock ni ticket. Vacía o ausente = sin nota. */
    nota?: string | undefined;
  }>;

/** E8: una promoción al pedido de la mesa, con la misma salida a cocina y la misma nota que un producto. */
export type EntradaDeAgregarPromocionAlPedido = EntradaDeAgregarLineaDeConjunto &
  Readonly<{
    salida?: "AHORA" | "DESPUES" | undefined;
    nota?: string | undefined;
  }>;

export type EntradaDeLiberarMesa = Readonly<{ cuentaId: string }>;
export type SalidaDeLiberarMesa = Readonly<{ yaEstabaLibre: boolean }>;

/**
 * `tomarPedido` (E7 §3.4): abre la cuenta de una mesa con la mesa como ancla. Guard (`cuentas.abrir`), la mesa existe, está en el alcance de quien pide y
 * está activa. Los comensales son obligatorios (entero de 1 a 99): se validan antes de leer nada. Si la mesa ya tiene una cuenta abierta devuelve ESA (dos mozos que
 * tocan «Tomar pedido»: misma cuenta, `yaExistia`, con los comensales del primero); si es la cuenta de reserva de una unión o una división, `MESA_UNIDA` o `MESA_DIVIDIDA` (el índice de ancla
 * de la base lo impondría aunque este código fallara). Al abrir, guarda en la misma transacción los comensales y las sillas de la mesa; si hay más comensales que sillas AVISA y lo
 * registra (`excedeLasSillas`), no bloquea. Abrir la pantalla de una mesa libre NO abre cuenta. Audita `PEDIDO_TOMADO` con los comensales.
 */
export async function tomar(
  tx: TxDeSalon,
  contexto: ContextoOperativo,
  persona: PersonaId,
  entrada: EntradaDeTomarPedido,
): Promise<R<SalidaDeTomarPedido>> {
  const { empresaId } = contexto;
  const comensales = comensalesDeCuenta(entrada.comensales);
  if (!comensales.ok) return comensales;
  const ids = exigirUuid(entrada.cuentaId, entrada.mesaId);
  if (!ids.ok) return ids;
  const mesa = await tx.mesas.obtener(empresaId, entrada.mesaId);
  if (mesa === null) return err("MESA_NO_ENCONTRADA");
  const alcance = await exigirAlcance(tx, contexto, mesa.sucursalId);
  if (!alcance.ok) return alcance;
  if (!mesa.activa) return err("MESA_INACTIVA");
  const ancla = { tipo: ANCLA_DE_MESA, id: mesa.id };
  const ocupada = await cuentaAbiertaPorAncla(tx, empresaId, ancla);
  if (ocupada !== null) {
    const usable = exigirCuentaUsable(await claseDeCuenta(tx, contexto, ocupada), false);
    if (!usable.ok) return usable;
    const vigente = await tx.ocupaciones.obtener(empresaId, ocupada.id);
    return ok({ cuentaId: ocupada.id, yaExistia: true, ...vistaDeLaOcupacion(vigente) });
  }
  // Sin servicio abierto en la sucursal no se toman pedidos en el salón (D4, fijo). `FOR SHARE` ordena esta apertura contra quien cierra el servicio a la vez.
  if ((await tx.servicios.abiertoDeLaSucursal(empresaId, mesa.sucursalId, "COMPARTIR")) === null) {
    return err("SERVICIO_NO_ABIERTO");
  }
  const abierta = await abrirCuentaEnTx(tx, contexto, persona, {
    cuentaId: entrada.cuentaId,
    sucursalId: mesa.sucursalId,
    departamentoId: entrada.departamentoId,
    ancla,
    etiqueta: rotuloDeMesa(mesa.numero),
  });
  if (!abierta.ok) return abierta;
  if (abierta.valor.yaExistia) {
    // Otra operación la abrió entre la lectura y el alta: queda la del primero.
    const vigente = await tx.ocupaciones.obtener(empresaId, abierta.valor.cuentaId);
    return ok({
      cuentaId: abierta.valor.cuentaId,
      yaExistia: true,
      ...vistaDeLaOcupacion(vigente),
    });
  }
  const ocupacion = {
    cuentaId: abierta.valor.cuentaId,
    sucursalId: mesa.sucursalId,
    mesaId: mesa.id,
    comensales: comensales.valor,
    sillas: mesa.sillas,
    registradaPor: persona,
    registradaEn: contexto.ahora,
  };
  await tx.ocupaciones.insertar(empresaId, ocupacion);
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: persona,
    accion: "PEDIDO_TOMADO",
    entidad: "cuenta_consumo",
    entidadId: abierta.valor.cuentaId,
    despues: {
      mesaId: mesa.id,
      numero: mesa.numero,
      sucursalId: mesa.sucursalId,
      ...ocupacionParaAuditar(ocupacion),
    },
  });
  return ok({
    cuentaId: abierta.valor.cuentaId,
    yaExistia: false,
    comensales: ocupacion.comensales,
    sillas: ocupacion.sillas,
    excedeLasSillas: excedeLasSillas(ocupacion.comensales, ocupacion.sillas),
  });
}

/**
 * `agregarAlPedido` y `agregarPromocionAlPedido` (E8): agregan un producto o una promoción a la cuenta de una mesa (o de una hija de una división) con el precio del catálogo, nunca el del cliente, y deja
 * su estado de comanda (`AHORA` por defecto) en la misma transacción. Guard (`cuentas.agregar_linea`); la cuenta es de una mesa usable (la de reserva
 * de una unión o división no admite pedidos). Todo lo demás es de ventas (`agregarLineaEnTx`: jornada abierta, precio, congelado, repetir devuelve la
 * misma posición).
 */
async function agregar(
  tx: TxDeSalon,
  contexto: ContextoOperativo,
  entrada: Readonly<{
    cuentaId: string;
    lineaId: string;
    salida?: "AHORA" | "DESPUES" | undefined;
    nota?: string | undefined;
  }>,
  /** La línea la agrega ventas: un producto (`agregarLineaEnTx`) o una promoción (`agregarLineaDeConjuntoEnTx`). */
  agregarLaLinea: () => Promise<R<SalidaDeAgregarLinea>>,
): Promise<R<SalidaDeAgregarLinea>> {
  const { empresaId } = contexto;
  const ids = exigirUuid(entrada.cuentaId, entrada.lineaId);
  if (!ids.ok) return ids;
  if (entrada.salida !== undefined && entrada.salida !== "AHORA" && entrada.salida !== "DESPUES") {
    return err("ENTRADA_INVALIDA");
  }
  const cuenta = await cuentaPorId(tx, empresaId, entrada.cuentaId);
  if (cuenta === null) return err("CUENTA_NO_ENCONTRADA");
  const alcance = await exigirAlcance(tx, contexto, cuenta.sucursalId);
  if (!alcance.ok) return alcance;
  const usable = exigirCuentaUsable(await claseDeCuenta(tx, contexto, cuenta), true);
  if (!usable.ok) return usable;
  // Sin servicio abierto en la sucursal tampoco se agrega al pedido (D4, fijo): lo ya abierto antes de la migración espera a que alguien abra el servicio.
  if (
    (await tx.servicios.abiertoDeLaSucursal(empresaId, cuenta.sucursalId, "COMPARTIR")) === null
  ) {
    return err("SERVICIO_NO_ABIERTO");
  }
  // La nota se valida ANTES de escribir nada (una inválida no deja la línea a medias): vacía = sin nota.
  const nota = entrada.nota === undefined || entrada.nota.trim() === "" ? undefined : entrada.nota;
  if (nota !== undefined && !notaDeCocinaDesdeTexto(nota).ok) return err("ENTRADA_INVALIDA");
  const agregada = await agregarLaLinea();
  if (!agregada.ok) return agregada;
  const comanda = await registrarLineaDeComandaEnTx(tx, contexto, {
    cuentaId: entrada.cuentaId,
    lineaId: entrada.lineaId,
    salida: entrada.salida ?? "AHORA",
    nota,
  });
  if (!comanda.ok) return comanda;
  return agregada;
}

/**
 * `liberarMesa`: anula la cuenta de una mesa que no tiene ningún ítem vigente (la mesa queda libre). Guard (`cuentas.anular`); con algo vigente,
 * `MESA_CON_PEDIDO` (hay que anular los ítems). No se libera la cuenta de reserva de una unión ni de una división ni una hija. Repetir da
 * `yaEstabaLibre`. Anular no mira la jornada: es la salida de `ventas.cuentas_abiertas`.
 */
export async function liberar(
  tx: TxDeSalon,
  contexto: ContextoOperativo,
  persona: PersonaId,
  entrada: EntradaDeLiberarMesa,
): Promise<R<SalidaDeLiberarMesa>> {
  const { empresaId } = contexto;
  const ids = exigirUuid(entrada.cuentaId);
  if (!ids.ok) return ids;
  const cuenta = await cuentaPorId(tx, empresaId, entrada.cuentaId);
  if (cuenta === null) return err("CUENTA_NO_ENCONTRADA");
  const alcance = await exigirAlcance(tx, contexto, cuenta.sucursalId);
  if (!alcance.ok) return alcance;
  const usable = exigirCuentaUsable(await claseDeCuenta(tx, contexto, cuenta), false);
  if (!usable.ok) return usable;
  if (cuenta.estado === "ANULADA") return ok({ yaEstabaLibre: true });
  const lineas = await lineasDeCuenta(tx, empresaId, cuenta.id);
  if (lineas.some((l) => l.estado === "VIGENTE")) return err("MESA_CON_PEDIDO");
  const anulada = await anularCuentaEnTx(tx, contexto, persona, {
    cuentaId: cuenta.id,
    motivoDelSistema: MOTIVO_MESA_LIBERADA,
  });
  if (!anulada.ok) return anulada;
  return ok({ yaEstabaLibre: anulada.valor.yaEstabaAnulada });
}

export function armarPedido(dependencias: DependenciasDeSalon) {
  const comando = armarComando(dependencias);
  const tomarPedido = comando(accionesDeCaso(DECLARACIONES.tomarPedido), tomar);
  return {
    /**
     * Dos mozos que tocan «Tomar pedido» a la vez en la misma mesa libre: la única de la base deja pasar a uno; el otro vuelve a pedir y recibe la
     * cuenta del que ganó (`yaExistia`), no un error.
     */
    async tomarPedido(
      contexto: ContextoOperativo,
      entrada: EntradaDeTomarPedido,
    ): Promise<R<SalidaDeTomarPedido>> {
      const primero = await tomarPedido(contexto, entrada);
      return primero.ok || primero.error !== "MESA_NO_LIBRE"
        ? primero
        : tomarPedido(contexto, entrada);
    },
    agregarAlPedido: comando(
      accionesDeCaso(DECLARACIONES.agregarAlPedido),
      (tx, contexto, persona, entrada: EntradaDeAgregarAlPedido) => {
        const { salida: _salida, nota: _nota, ...paraVentas } = entrada;
        void _salida;
        void _nota;
        return agregar(tx, contexto, entrada, () =>
          agregarLineaEnTx(tx, contexto, persona, paraVentas, {
            stock: dependencias.stock,
            autorizarPrecioAbierto: autorizacionDePrecioAbierto(tx, contexto, dependencias.reglas),
            autorizarCortesia: autorizacionDeCortesia(tx, contexto, dependencias.reglas),
          }),
        );
      },
    ),
    /** E8: la misma puerta que `agregarAlPedido`, para una promoción (la línea la sella ventas con `agregarLineaDeConjuntoEnTx`). */
    agregarPromocionAlPedido: comando(
      accionesDeCaso(DECLARACIONES.agregarPromocionAlPedido),
      (tx, contexto, persona, entrada: EntradaDeAgregarPromocionAlPedido) => {
        const { salida: _salida, nota: _nota, ...paraVentas } = entrada;
        void _salida;
        void _nota;
        return agregar(tx, contexto, entrada, () =>
          agregarLineaDeConjuntoEnTx(tx, contexto, persona, paraVentas, {
            stock: dependencias.stock,
            autorizarCortesia: autorizacionDeCortesia(tx, contexto, dependencias.reglas),
          }),
        );
      },
    ),
    liberarMesa: comando(accionesDeCaso(DECLARACIONES.liberarMesa), liberar),
  };
}
