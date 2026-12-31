import type { Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDeStock } from "./errores";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto } from "../../../primitivas/tiempo/fecha-civil";
import type { LineaVendida, OpcionElegida } from "../dominio/explosion";
import { explotarLoQueSePueda } from "../dominio/explosion-tolerante";
import { registrarSinDescontar } from "./sin-descontar";
import { huellaDeComando } from "../dominio/huella";
import { MOTIVO_DE_VENTA } from "../dominio/motivos";
import {
  ORIGEN_ANULACION_DE_ITEM,
  ORIGEN_EJEMPLAR_DE_TICKET,
  type RenglonDeLibro,
} from "../dominio/movimiento";
import type { TxDeStock } from "./contrato";
import { registrarConsumoSinCobertura } from "./cobertura-de-venta";
import { leerLineas, opcionesParaExplotar } from "./lineas-de-la-salida";
import { buscarRepeticion, registrarMovimientoEnTx } from "./movimiento-en-tx";
import { leerConfirmaciones, leerId } from "./movimientos-comun";
import type {
  EntradaDeSalidaPorPerdida,
  EntradaDeSalidaPorVenta,
  SalidaDeSalidaPorVenta,
} from "./tipos-de-puertos";
import { estadoDelModuloDeStock, productosParaExplotar } from "./lectura-de-venta";

type R<S> = Resultado<S, ErrorDeStock>;

// ---- la salida por venta -------------------------------------------------------------------------------------------------------

/** La clave de idempotencia de la salida de un ejemplar: derivada, no un UUID (nadie puede ocuparla a mano) y la misma en cada llamada. */
export const claveDeLaSalidaDeVenta = (ejemplarId: string): string => `venta_${ejemplarId}`;
/** La clave de la anulación espejo de la salida de un ejemplar. */
export const claveDeLaReversionDeVenta = (ejemplarId: string): string =>
  `anulacion_venta_${ejemplarId}`;

/**
 * La salida de stock por una venta (E5 §3.3, `ConsumoDeStock.registrarSalidaPorVentaEnTx`). Corre en la transacción del llamador (el cierre de la
 * cuenta de ventas) y no autoriza: deja en `accion` la que puso ventas. La IDENTIDAD es el origen (el ejemplar del ticket): lo PRIMERO que hace
 * es buscar una salida de ese ejemplar y, si la hay, la devuelve con `yaExistia` aunque la receta haya cambiado entre las dos llamadas (el
 * primer hecho manda; la base lo impone con el único de origen aunque cambie la clave). Después explota cada línea con las versiones selladas
 * de lo vendido (`explotarConsumo`: una sola regla, pura; lo que no deja descontar lo separa `explotarLoQueSePueda`), escribe UN movimiento `VENTA` con la `fecha_negocio` del ticket y devuelve las
 * excepciones `FALTA_RECETA` (la venta pasa, D140) y los avisos. Si ninguna línea descuenta no escribe nada (`movimientoId: null`). Un error de
 * acá (depósito, producto, control de existencia negativa) lo devuelve el llamador y revierte su transacción entera: ni número ni ticket. Una receta mal cargada no es error: queda anotada (`registrarSinDescontar`).
 * Con el módulo apagado, en solo lectura o en desarrollo devuelve el motivo y no escribe (P20).
 */
export async function registrarSalidaPorVenta(
  tx: TxDeStock,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  entrada: EntradaDeSalidaPorVenta,
): Promise<R<SalidaDeSalidaPorVenta>> {
  return registrarSalidaDeLoPedido(tx, contexto, reglas, entrada, SALIDA_DE_VENTA);
}

/**
 * La salida de lo que se anuló después de enviarlo y se perdió o se consumió: la MISMA explosión de receta que una venta (una sola regla), con motivo `MERMA` y la anulación como origen, así
 * repetirla no descuenta dos veces. No deja el aviso de «se vendió sin receta» (no es una venta).
 */
export async function registrarSalidaPorPerdida(
  tx: TxDeStock,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  entrada: EntradaDeSalidaPorPerdida,
): Promise<R<SalidaDeSalidaPorVenta>> {
  return registrarSalidaDeLoPedido(tx, contexto, reglas, entrada, SALIDA_DE_PERDIDA);
}

/** Lo que distingue una salida de la otra: de dónde viene, con qué motivo y con qué clave e huella se la reconoce. */
type IdentidadDeLaSalida = Readonly<{
  origen: string;
  motivo: string;
  clave: (id: string) => string;
  comando: string;
  avisaSinCobertura: boolean;
}>;
const SALIDA_DE_VENTA: IdentidadDeLaSalida = {
  origen: ORIGEN_EJEMPLAR_DE_TICKET,
  motivo: MOTIVO_DE_VENTA,
  clave: claveDeLaSalidaDeVenta,
  comando: "salida_por_venta",
  avisaSinCobertura: true,
};
const SALIDA_DE_PERDIDA: IdentidadDeLaSalida = {
  origen: ORIGEN_ANULACION_DE_ITEM,
  motivo: "MERMA",
  clave: (id) => `perdida_${id}`,
  comando: "salida_por_perdida",
  avisaSinCobertura: false,
};

async function registrarSalidaDeLoPedido(
  tx: TxDeStock,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  entrada: EntradaDeSalidaPorVenta | EntradaDeSalidaPorPerdida,
  identidad: IdentidadDeLaSalida,
): Promise<R<SalidaDeSalidaPorVenta>> {
  const estado = await estadoDelModuloDeStock(tx, contexto, reglas);
  if (estado !== "ACTIVO") return err(estado);
  const origen = (typeof entrada.origen === "object" ? entrada.origen : null) as {
    tipo: unknown;
    id: unknown;
  } | null;
  const ejemplarId = leerId(origen?.id);
  if (origen === null || origen.tipo !== identidad.origen || ejemplarId === null) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  const referencia = { tipo: identidad.origen, id: ejemplarId };
  const clave = identidad.clave(ejemplarId);
  // La huella es la identidad del ejemplar: lo que se vendió no puede cambiar y lo que stock explotó no se vuelve a mirar.
  const huella = huellaDeComando(identidad.comando, [ejemplarId], []);

  const repetido = await buscarRepeticion(tx, contexto, {
    clase: "SALIDA",
    clave,
    huella,
    origen: referencia,
  });
  if (!repetido.ok) return repetido;
  if (repetido.valor !== null) {
    return ok({ movimientoId: repetido.valor.id, yaExistia: true, excepciones: [], avisos: [] });
  }

  const confirmaciones = leerConfirmaciones(entrada.confirmaciones);
  if (!confirmaciones.ok) return confirmaciones;
  if (!(entrada.hechoEn instanceof Date) || Number.isNaN(entrada.hechoEn.getTime())) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  // Solo la venta trae la fecha de negocio (la de su ticket); la de una pérdida la fija la base, por reloj (0030).
  const fechaDeNegocio =
    "fechaDeNegocio" in entrada && typeof entrada.fechaDeNegocio === "string"
      ? fechaCivilDesdeTexto(entrada.fechaDeNegocio)
      : null;
  if (identidad === SALIDA_DE_VENTA && (fechaDeNegocio === null || !fechaDeNegocio.ok)) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  const lineas = leerLineas(entrada.renglones);
  if (!lineas.ok) return lineas;
  const deposito = await cargarDepositoNormal(tx, contexto, entrada.depositoId);
  if (!deposito.ok) return deposito;

  const productos = await productosParaExplotar(
    tx,
    contexto,
    lineas.valor.map((l) => l.productoId),
    // Receta propia por sucursal (0116): rige la de la sucursal del depósito del que sale la mercadería.
    deposito.valor.sucursalId,
  );
  if (lineas.valor.some((l) => !productos.has(l.productoId))) return err("PRODUCTO_NO_ENCONTRADO");
  const elegidas = await opcionesParaExplotar(tx, contexto, lineas.valor);
  if (!elegidas.ok) return elegidas;
  // DEC-STK-024: el elaborado de una opción sin artículo activo se explota por su receta vigente (la de la sucursal del depósito, como la del
  // plato). Lo ya leído para las líneas no se pisa.
  const deInsumos =
    elegidas.valor.insumosSinArticulo.length === 0
      ? new Map()
      : await productosParaExplotar(
          tx,
          contexto,
          elegidas.valor.insumosSinArticulo,
          deposito.valor.sucursalId,
        );
  const paraExplotar = new Map([...deInsumos, ...productos]);
  const aVender: LineaVendida[] = lineas.valor.map((l) => ({
    posicion: l.posicion,
    productoId: l.productoId,
    cantidad: l.cantidad,
    unidadDeVentaId: l.unidadDeVentaId,
    variante: l.varianteId === null ? null : (elegidas.valor.variantes.get(l.varianteId) ?? null),
    opciones: l.opcionIds.map((id) => elegidas.valor.opciones.get(id) as OpcionElegida),
    ...(l.renglon === undefined ? {} : { renglon: l.renglon }),
  }));
  const posible = explotarLoQueSePueda({
    lineas: aVender,
    productos: paraExplotar,
    articulosDeInsumos: elegidas.valor.articulosDeInsumos,
  });
  if (!posible.ok) {
    switch (posible.error.codigo) {
      case "PRODUCTO_DESCONOCIDO":
        return err("PRODUCTO_NO_ENCONTRADO");
      case "FUERA_DE_RANGO":
        return err("CANTIDAD_INVALIDA");
      default:
        return err(posible.error.codigo);
    }
  }
  const { explosion } = posible.valor;
  const [noSale] = posible.valor.sinDescontar;
  if (entrada.exigirTodo === true && noSale !== undefined) {
    return err(
      noSale.motivo === "SIN_DEPOSITO_DE_VENTA" ? "DEPOSITO_NO_ENCONTRADO" : noSale.motivo,
    );
  }
  // Un plato compartido sale aparte: sus avisos se juntan en el ejemplar de la venta.
  const deLaVenta = "ejemplarDeLaVenta" in entrada ? leerId(entrada.ejemplarDeLaVenta) : null;
  // «Avisa y cobra»: lo que la receta no deja descontar queda anotado, en la misma transacción.
  await registrarSinDescontar(tx, contexto, {
    origen: {
      entidad: identidad === SALIDA_DE_VENTA ? "ejemplar_de_ticket" : "anulacion_de_item",
      id: deLaVenta ?? ejemplarId,
    },
    sucursalId: deposito.valor.sucursalId,
    renglones: posible.valor.sinDescontar,
  });

  // DEC-STK-026: lo que se vendió sin de dónde descontar queda registrado (para el aviso al cobrar); la venta pasa igual.
  if (identidad.avisaSinCobertura) {
    await registrarConsumoSinCobertura(tx, contexto, {
      ejemplarId: deLaVenta ?? ejemplarId,
      sucursalId: deposito.valor.sucursalId,
      avisos: explosion.avisos,
    });
  }

  const renglones: RenglonDeLibro[] = explosion.renglones.map((r) => ({
    depositoId: deposito.valor.id,
    articuloId: r.articuloId,
    composicionId: r.composicionId,
    cantidad: r.cantidad,
  }));
  if (renglones.length === 0) {
    return ok({
      movimientoId: null,
      yaExistia: false,
      excepciones: explosion.excepciones,
      avisos: explosion.avisos,
    });
  }
  const registrado = await registrarMovimientoEnTx(tx, contexto, {
    clase: "SALIDA",
    motivo: identidad.motivo,
    detalle: null,
    origen: referencia,
    depositoId: deposito.valor.id,
    accion: entrada.accion,
    anulaA: null,
    conteoId: null,
    clave,
    huella,
    hechoEn: entrada.hechoEn,
    fechaDeNegocio: fechaDeNegocio?.ok === true ? fechaDeNegocio.valor : null,
    renglones,
    confirmaciones: confirmaciones.valor,
  });
  if (!registrado.ok) return registrado;
  if (registrado.valor.yaExistia) {
    return ok({
      movimientoId: registrado.valor.movimiento.id,
      yaExistia: true,
      excepciones: [],
      avisos: [],
    });
  }
  return ok({
    movimientoId: registrado.valor.movimiento.id,
    yaExistia: false,
    excepciones: explosion.excepciones,
    avisos: [
      ...explosion.avisos,
      ...registrado.valor.excepciones.map((negativa) => ({
        tipo: "EXISTENCIA_NEGATIVA" as const,
        ...negativa,
      })),
    ],
  });
}

/**
 * El depósito de un puerto: existe, está activo y es de uso normal (cuarentena y rechazo no venden ni reciben compras, P22). No mira el
 * alcance de sucursales: quien llama (ventas, compras) ya lo hizo con su propia acción.
 */
export async function cargarDepositoNormal(
  tx: Pick<TxDeStock, "depositos">,
  contexto: Pick<ContextoOperativo, "empresaId">,
  id: unknown,
) {
  const depositoId = leerId(id);
  if (depositoId === null) return err("DEPOSITO_NO_ENCONTRADO" as const);
  const deposito = await tx.depositos.obtener(contexto.empresaId, depositoId);
  if (deposito === null) return err("DEPOSITO_NO_ENCONTRADO" as const);
  if (!deposito.activo) return err("DEPOSITO_INACTIVO" as const);
  if (deposito.uso !== "NORMAL") return err("MOTIVO_NO_PERMITIDO" as const);
  return ok(deposito);
}

/**
 * El depósito donde entra la mercadería de una compra recibida (`EntradaPorOrigen`): de la empresa y activo, de CUALQUIER uso. Una entrada de compra puede ir directo a
 * cuarentena o a rechazo (decisión del dueño, 14/11/2026; compras N3); lo que no es una compra no llega acá (el motivo se valida antes y la base lo exige en
 * `renglon_de_movimiento_validar`, 0064). La venta sigue usando `cargarDepositoNormal`.
 */
export async function cargarDepositoDeEntrada(
  tx: Pick<TxDeStock, "depositos">,
  contexto: Pick<ContextoOperativo, "empresaId">,
  id: unknown,
) {
  const depositoId = leerId(id);
  if (depositoId === null) return err("DEPOSITO_NO_ENCONTRADO" as const);
  const deposito = await tx.depositos.obtener(contexto.empresaId, depositoId);
  if (deposito === null) return err("DEPOSITO_NO_ENCONTRADO" as const);
  if (!deposito.activo) return err("DEPOSITO_INACTIVO" as const);
  return ok(deposito);
}
