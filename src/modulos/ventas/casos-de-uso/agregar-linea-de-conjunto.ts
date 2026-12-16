import type { ContextoOperativo } from "../../../contexto/contexto";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { importeAJson } from "../../../primitivas/dinero/importe";
import { precioUnitarioATexto } from "../../../primitivas/dinero/precio-unitario";
import { precioDeVentaDesdeTexto } from "../../../primitivas/dinero/precio-de-venta";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  cotizarConjunto,
  eleccionesDeUnaLineaSellada,
  huellaDeLineaDeConjunto,
} from "../../catalogo/publico";
import { confirmacionesDesdeTexto, decidirAgregarLinea } from "../dominio/decisiones";
import { cuentaId, lineaId } from "../dominio/identificadores";
import type { Linea } from "../persistencia/repositorio-de-cuentas";
import type { SalidaDeAgregarLinea } from "./agregar-linea";
import { aJson, calcularLasLineas } from "./calculo";
import {
  exigirAlcance,
  exigirJornadaAbierta,
  exigirUuid,
  prepararComando,
  traducir,
  type OpcionesDeLaVenta,
} from "./comun";
import type { DependenciasDeVentas, TxDeVentas } from "./contrato";
import type { ErrorDeVentas } from "./errores";

type R<S> = Resultado<S, ErrorDeVentas>;

/**
 * Una elección de la hoja de venta: una por cada `(posición, unidad)` del combo. En un lugar fijo no se manda producto. La medida se manda solo si el plato
 * ofrece varias (0189).
 */
export type EleccionDeLineaDeConjunto = Readonly<{
  posicion: number;
  unidad: number;
  productoId?: string | undefined;
  varianteOpcionId?: string | undefined;
  opcionIds: readonly string[];
}>;

export type EntradaDeAgregarLineaDeConjunto = Readonly<{
  cuentaId: string;
  /** Lo manda la pantalla: es la clave de idempotencia de la línea. */
  lineaId: string;
  /** El combo. La cantidad no se manda: es 1 (S-2). */
  productoId: string;
  elecciones: readonly EleccionDeLineaDeConjunto[];
  confirmaciones?: readonly string[] | undefined;
}>;

const ARS = "ARS";

const comoPedido = (entrada: EntradaDeAgregarLineaDeConjunto) =>
  entrada.elecciones.map((e) => ({
    posicion: e.posicion,
    unidad: e.unidad,
    productoId: e.productoId ?? null,
    varianteOpcionId: e.varianteOpcionId ?? null,
    opcionIds: e.opcionIds,
  }));

/**
 * ¿La línea ya guardada con este `lineaId` es este mismo pedido? Misma cuenta, mismo combo y la misma huella (E8 §3.4) que lo que se selló, leído contra el
 * contenido de la versión que se vendió (de solo inserción): un reintento devuelve lo hecho aunque el combo se haya pausado o cambiado después.
 */
async function esElMismoPedido(
  tx: TxDeVentas,
  contexto: ContextoOperativo,
  existente: Linea,
  entrada: EntradaDeAgregarLineaDeConjunto,
): Promise<boolean> {
  if (existente.cuentaId !== entrada.cuentaId || existente.productoId !== entrada.productoId) {
    return false;
  }
  const sellos = (await tx.lineasDeConjunto.deLasLineas(contexto.empresaId, [existente.id])).get(
    existente.id,
  );
  if (sellos === undefined) return false;
  const version = await tx.conjuntos.version(contexto.empresaId, sellos.versionId);
  if (version === null) return false;
  const guardadas = eleccionesDeUnaLineaSellada(
    version.componentes,
    sellos.unidades.map((u) => ({
      posicion: u.posicion,
      unidad: u.unidad,
      productoId: u.productoId,
      varianteOpcionId: u.variante?.opcionId ?? null,
      opcionIds: u.opciones.map((o) => o.opcionId),
    })),
  );
  if (guardadas === null) return false;
  const huella = (componentes: ReturnType<typeof comoPedido>) =>
    huellaDeLineaDeConjunto({
      cuentaId: entrada.cuentaId,
      productoId: entrada.productoId,
      componentes: componentes.map((c) => ({ ...c, cambios: [] })),
    });
  return huella(guardadas) === huella(comoPedido(entrada));
}

/**
 * `agregarLineaDeConjunto` (E8 §3.4): la línea de un combo (promoción) en una cuenta abierta. La MISMA puerta que `agregarLinea` (guard
 * `cuentas.agregar_linea`, alcance de la sucursal, jornada abierta, `lineaId` de la pantalla como idempotencia, posición reservada con el `UPDATE … WHERE
 * ABIERTA`), con el precio y las unidades que cotiza el catálogo (`cotizarConjunto`) en la MISMA transacción: el precio es el del combo (cantidad 1, sin recargos,
 * PP-3), la alícuota es la de todas sus unidades (restricción B, DEC-VEN-110) y cada unidad se sella con lo que el catálogo decía al vender (versión, producto,
 * medida, precio de lista, alícuota y opciones). Línea, sellos, total y auditoría `LINEA_AGREGADA` van juntos o nada (la base exige al confirmar que los sellos
 * estén completos). La línea descuenta stock si alguna unidad lo descuenta. Repetir con el mismo pedido devuelve la misma posición (`yaExistia`); el mismo
 * `lineaId` con otro pedido es `LINEA_ID_EN_USO`.
 */
export async function agregarLineaDeConjuntoEnTx(
  tx: TxDeVentas,
  contexto: ContextoOperativo,
  persona: PersonaId,
  entrada: EntradaDeAgregarLineaDeConjunto,
  ventaOpciones: OpcionesDeLaVenta = {},
): Promise<R<SalidaDeAgregarLinea>> {
  const { empresaId } = contexto;
  const ids = exigirUuid(
    entrada.cuentaId,
    entrada.lineaId,
    entrada.productoId,
    ...entrada.elecciones.flatMap((e) => [
      ...(e.productoId === undefined ? [] : [e.productoId]),
      ...(e.varianteOpcionId === undefined ? [] : [e.varianteOpcionId]),
      ...e.opcionIds,
    ]),
  );
  if (!ids.ok) return ids;

  const cuenta = await tx.cuentas.obtener(empresaId, cuentaId(entrada.cuentaId));
  if (cuenta === null) return err("CUENTA_NO_ENCONTRADA");
  const alcance = await exigirAlcance(tx, contexto, cuenta.sucursalId);
  if (!alcance.ok) return alcance;
  const jornada = await exigirJornadaAbierta(
    tx,
    contexto,
    cuenta.sucursalId,
    ventaOpciones.jornada,
  );
  if (!jornada.ok) return jornada;
  const confirmaciones = confirmacionesDesdeTexto(entrada.confirmaciones);
  if (!confirmaciones.ok) return confirmaciones;

  const existente = await tx.cuentas.obtenerLinea(empresaId, lineaId(entrada.lineaId));
  if (existente !== null) {
    if (!(await esElMismoPedido(tx, contexto, existente, entrada))) return err("LINEA_ID_EN_USO");
    const lineas = await tx.cuentas.lineasDeCuenta(empresaId, cuenta.id);
    return ok({
      posicion: existente.posicion,
      precioUnitario: { moneda: ARS, monto: existente.precioUnitario },
      totalProvisorio: aJson(calcularLasLineas(lineas)),
      yaExistia: true,
    });
  }

  const cotizacion = await cotizarConjunto(tx, {
    empresaId,
    sucursalId: cuenta.sucursalId,
    productoId: entrada.productoId,
    elecciones: comoPedido(entrada),
    ahora: contexto.ahora,
  });
  if (!cotizacion.ok) return cotizacion;
  const combo = cotizacion.valor;
  const precio = precioDeVentaDesdeTexto(combo.precioUnitario);
  if (!precio.ok)
    throw new Error("el catálogo devolvió un precio de combo que no es un importe exacto");
  const decision = decidirAgregarLinea({
    estadoDeLaCuenta: cuenta.estado,
    precioUnitario: precio.valor,
    confirmaciones: confirmaciones.valor,
  });
  if (!decision.ok) return decision;

  // La línea descuenta stock si alguna de sus unidades lo descuenta (lo dice stock; sin puerto, ninguna). El cierre manda las unidades, nunca el combo (§3.5).
  const productosDeUnidades = [...new Set(combo.unidades.map((u) => u.productoId))];
  const controlaStock =
    ventaOpciones.stock !== undefined &&
    [
      ...(
        await ventaOpciones.stock.controla(tx, contexto, productosDeUnidades, cuenta.sucursalId)
      ).values(),
    ].some((c) => c.controla);

  const posicion = await tx.cuentas.reservarPosicion(empresaId, cuenta.id);
  if (posicion === null) return err("CUENTA_NO_ABIERTA");
  const precioUnitario = precioUnitarioATexto(precio.valor);
  const insertada = await tx.cuentas.insertarLinea(empresaId, {
    id: lineaId(entrada.lineaId),
    cuentaId: cuenta.id,
    posicion,
    productoId: combo.productoId,
    descripcion: combo.descripcion,
    nombreDeCocina: null,
    varianteOpcionId: null,
    varianteNombre: null,
    varianteVersionDeOpcionId: null,
    precioId: combo.precioId,
    origenDelPrecio: combo.origenDelPrecio,
    precioBase: precioUnitario,
    precioUnitario,
    cantidad: "1",
    unidadDeVenta: "UNIDAD",
    pasoDeCantidad: "1",
    alicuota: combo.alicuota,
    clasificacion: combo.clasificacion,
    controlaStock,
    creadaPor: persona,
    creadaEn: contexto.ahora,
    opciones: [],
  });
  if (!insertada) return err("LINEA_ID_EN_USO");
  await tx.lineasDeConjunto.sellar(empresaId, {
    lineaId: entrada.lineaId,
    productoId: combo.productoId,
    versionId: combo.versionId,
    unidades: combo.unidades,
  });

  const lineas = await tx.cuentas.lineasDeCuenta(empresaId, cuenta.id);
  const calculado = calcularLasLineas(lineas);
  await tx.cuentas.fijarTotal(empresaId, cuenta.id, importeAJson(calculado.total).monto);
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: persona,
    accion: "LINEA_AGREGADA",
    entidad: "linea_cuenta",
    entidadId: entrada.lineaId,
    despues: {
      cuentaId: cuenta.id,
      posicion,
      productoId: combo.productoId,
      descripcion: combo.descripcion,
      cantidad: "1",
      precioUnitario,
      origenDelPrecio: "CATALOGO",
      versionDelCombo: combo.versionId,
      componentes: combo.unidades.map((u) => ({
        posicion: u.posicion,
        unidad: u.unidad,
        productoId: u.productoId,
      })),
      totalProvisorio: importeAJson(calculado.total).monto,
    },
  });
  return ok({
    posicion,
    precioUnitario: { moneda: ARS, monto: precioUnitario },
    totalProvisorio: importeAJson(calculado.total),
    yaExistia: false,
  });
}

export function armarAgregarLineaDeConjunto(dependencias: DependenciasDeVentas) {
  return async function agregarLineaDeConjunto(
    contexto: ContextoOperativo,
    entrada: EntradaDeAgregarLineaDeConjunto,
  ): Promise<R<SalidaDeAgregarLinea>> {
    const resultado = await dependencias.transacciones.ejecutar({ contexto }, async (tx) => {
      const persona = await prepararComando(tx, contexto, dependencias.reglas, [
        "cuentas.agregar_linea",
      ]);
      if (!persona.ok) return persona;
      return agregarLineaDeConjuntoEnTx(tx, contexto, persona.valor, entrada, {
        stock: dependencias.stock,
      });
    });
    return traducir(resultado, dependencias.stock);
  };
}
