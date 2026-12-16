import {
  crearCasosDeUsoDeStock,
  crearConsultasDeStock,
  type CasosDeUsoDeStock,
  type TxDeStock,
} from "../../src/modulos/stock/publico";
import type { Transacciones } from "../../src/puertos/transacciones";
import { nombreAlAzarDeProducto, productoDeBase } from "../integracion/catalogo-apoyo";
import type { BaseDePruebas } from "../integracion/global";
import { articuloDeBase, depositoDeBase, existenciaDe } from "../integracion/stock-apoyo";
import {
  REGLAS_DE_PRUEBA_CON_STOCK,
  montarVentas,
  nuevaClave,
  nuevoId,
  valorDe,
  type EscenarioDeVentas,
  type MundoDeVentas,
} from "../integracion/ventas-apoyo";

/**
 * El «Dado» de los escenarios de negocio (ver `catalogo.ts`): arma, con los apoyos de las pruebas de integración de ventas y stock (no los duplica), lo que un escenario necesita para
 * empezar: una empresa con su sucursal y su depósito de venta, ingredientes con existencia, platos con receta y una caja abierta. Todo lo que se prueba pasa por los casos de uso
 * reales con el rol real de la aplicación; el SQL del dueño de la base solo deja armado el mundo.
 */

/** Una empresa lista para vender: su sucursal, su gerente y su depósito de venta. */
export type Empresa = Readonly<{ e: EscenarioDeVentas; dep: string }>;

/** Una caja con su sesión abierta (el dinero del mostrador entra ahí). */
export type CajaAbierta = Awaited<ReturnType<MundoDeVentas["cajaAbierta"]>>;

/** Un insumo con artículo de stock: el producto, el artículo y la unidad en que se guarda. */
export type Insumo = Readonly<{ producto: string; articulo: string; unidad: string }>;

/** Un renglón de una receta: insumo, cantidad (texto decimal) y la unidad de esa cantidad. */
export type IngredienteDeReceta = readonly [insumo: Insumo, cantidad: string];

/**
 * La clave de idempotencia de un movimiento de stock tiene que ser un UUID (lo genera la pantalla; `movimientos-comun.ts`); la de ventas, en cambio, es un texto libre (`nuevaClave`).
 * Mezclarlas dio `IDENTIFICADOR_INVALIDO` en todos los escenarios (16/12/2026): esta guarda lo dice con su nombre antes de llamar al caso de uso.
 */
const claveDeStock = (): string => {
  const clave = nuevoId();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clave))
    throw new Error(`la clave de stock no es un UUID: ${clave}`);
  return clave;
};

const DIMENSION_DE = { UNIDAD: "CONTEO", GRAMO: "MASA", MILILITRO: "VOLUMEN" } as const;

export async function armarElDado(base: BaseDePruebas) {
  const m = await montarVentas(base, { stock: true, conexiones: 8 });
  const stock: CasosDeUsoDeStock = crearCasosDeUsoDeStock({
    transacciones: m.entorno as unknown as Transacciones<TxDeStock>,
    reglas: REGLAS_DE_PRUEBA_CON_STOCK,
  });
  const consultas = crearConsultasDeStock({
    transacciones: m.entorno as unknown as Parameters<
      typeof crearConsultasDeStock
    >[0]["transacciones"],
    reglas: REGLAS_DE_PRUEBA_CON_STOCK,
  });

  /** DADO una empresa con su sucursal y su depósito de venta. */
  const empresa = async (): Promise<Empresa> => {
    const e = await m.escenario();
    const dep = await depositoDeBase(m.dueno, e, { deVenta: true });
    return { e, dep };
  };

  /** El producto con el nombre de la carta (más un sufijo único de letras): lo que se ve en pantallas y en el depósito. */
  const ponerNombre = async (producto: string, nombre: string): Promise<void> => {
    const completo = nombreAlAzarDeProducto(nombre);
    await m.dueno.query("update producto set nombre = $2, nombre_clave = $3 where id = $1", [
      producto,
      completo,
      completo.normalize("NFC").toLowerCase(),
    ]);
  };

  /** DADO un insumo (por defecto, por unidad) con esa existencia en el depósito de venta, cargada por una compra real. */
  const insumo = async (
    { e, dep }: Empresa,
    datos: Readonly<{
      existencia: string;
      unidad?: "UNIDAD" | "GRAMO" | "MILILITRO";
      /** Por defecto materia prima; un elaborado con artículo propio es `ELABORADO`. */
      clase?: "MATERIA_PRIMA" | "ELABORADO";
      /** El nombre como figura en la carta o en el depósito (se le suma un sufijo de letras para que no choque entre corridas). */
      nombre?: string;
    }>,
  ): Promise<Insumo> => {
    const unidad = datos.unidad ?? "UNIDAD";
    const a = await articuloDeBase(m.dueno, e, {
      clase: datos.clase ?? "MATERIA_PRIMA",
      unidadBase: unidad,
      dimension: DIMENSION_DE[unidad],
    });
    if (datos.nombre !== undefined) await ponerNombre(a.producto, datos.nombre);
    valorDe(
      await stock.registrarEntrada(e.gerente, {
        clave: claveDeStock(),
        depositoId: dep,
        motivo: "COMPRA",
        renglones: [{ productoId: a.producto, cantidad: datos.existencia, unidadId: unidad }],
      }),
    );
    return { producto: a.producto, articulo: a.articulo, unidad };
  };

  /**
   * DADO un plato vendible con su receta (rinde una porción) guardada por el caso de uso real. Con `precio` queda a ese precio de la empresa; con `null` no tiene precio propio
   * (el de un plato que se vende por tamaño es el de cada tamaño).
   */
  const plato = async (
    { e }: Empresa,
    datos: Readonly<{
      precio: string | null;
      receta: readonly IngredienteDeReceta[];
      /** El nombre como figura en la carta. */
      nombre?: string;
    }>,
  ): Promise<string> => {
    const producto =
      datos.precio === null
        ? await productoDeBase(m.dueno, e.empresa, { clase: "VENDIBLE" })
        : await m.productoVendible(e.empresa, datos.precio);
    if (datos.nombre !== undefined) await ponerNombre(producto, datos.nombre);
    valorDe(
      await stock.guardarComposicion(e.gerente, {
        productoId: producto,
        versionEsperada: 0,
        rinde: "1",
        componentes: datos.receta.map(([ingrediente, cantidad]) => ({
          productoId: ingrediente.producto,
          cantidad,
          unidadId: ingrediente.unidad,
        })),
      }),
    );
    return producto;
  };

  /**
   * DADO una opción («Guarnición: papas rústicas», «Extra queso») del plato, con lo que consume al venderse: cada renglón es un producto, su cantidad por unidad vendida y si
   * escala con el tamaño. Devuelve el id de la opción para agregarla a la línea (`opcionIds`). La base exige cargar la versión y su consumo en la misma transacción.
   */
  const opcionQueConsume = async (
    { e }: Empresa,
    plato: string,
    datos: Readonly<{
      nombre: string;
      consumos: ReadonlyArray<readonly [producto: string, cantidad: string]>;
    }>,
  ): Promise<string> => {
    await m.dueno.query("begin");
    try {
      const grupo = await m.grupoDeBase(e.empresa, plato, { clase: "ADICIONAL", nombre: "Extras" });
      const creada = await m.opcionDeBase(e.empresa, plato, grupo, { nombre: datos.nombre });
      let numero = 0;
      for (const [producto, cantidad] of datos.consumos) {
        numero += 1;
        await m.dueno.query(
          "insert into consumo_de_opcion (empresa_id, version_de_opcion_id, numero, insumo_id, cantidad, escala_con_tamano) values ($1, $2, $3, $4, $5, false)",
          [e.empresa, creada.version, numero, producto, cantidad],
        );
      }
      await m.dueno.query("commit");
      return creada.opcion;
    } catch (error) {
      await m.dueno.query("rollback");
      throw error;
    }
  };

  /**
   * CUANDO se anula el ticket de una venta cerrada: devuelve la función que lo anula con SIEMPRE la misma clave y los mismos ids (llamarla dos veces es el clic doble o el reintento).
   */
  const anulacion = ({ e }: Empresa, venta: Readonly<{ ticketId: string; ejemplarId: string }>) => {
    const entrada = {
      claveIdempotencia: nuevaClave(),
      ticketId: venta.ticketId,
      ejemplarBaseId: venta.ejemplarId,
      ejemplarNuevoId: nuevoId(),
      motivo: "Error del cajero",
      sucursalDeTrabajo: e.sucursal,
    };
    return () => m.casos.anularTicket(e.gerente, entrada);
  };

  /** ENTONCES: cuántos movimientos de anulación (la devolución al stock) dejó esa venta. */
  const movimientosDeAnulacion = (ejemplarId: string): Promise<number> =>
    m.contar(
      `select count(*) as n from movimiento_de_stock where origen_tipo = 'EJEMPLAR_DE_TICKET' and origen_id = $1 and clase = 'ANULACION'`,
      [ejemplarId],
    );

  /** DADO una caja abierta en la sucursal de la empresa. */
  const cajaAbierta = ({ e }: Empresa): Promise<CajaAbierta> => m.cajaAbierta(e);

  /**
   * CUANDO se vende y se cobra en efectivo en el mostrador un producto (con su variante, si es de tamaño): el pedido completo, con las claves e ids que mandaría la pantalla.
   * Mandar DOS VECES el mismo pedido es el clic doble o el reintento por un corte de red.
   */
  const pedidoDeMostrador = (
    { e }: Empresa,
    caja: CajaAbierta,
    datos: Readonly<{ producto: string; cantidad: string; total: string; varianteId?: string }>,
  ) => ({
    claveIdempotencia: nuevaClave(),
    cuentaId: nuevoId(),
    ejemplarId: nuevoId(),
    sucursalId: e.sucursal,
    lineas: [
      {
        lineaId: nuevoId(),
        productoId: datos.producto,
        opcionIds: [] as string[],
        cantidad: datos.cantidad,
        ...(datos.varianteId === undefined ? {} : { varianteId: datos.varianteId }),
      },
    ],
    totalEsperado: { moneda: "ARS", monto: datos.total },
    cobro: {
      cajaId: caja.cajaId,
      cobros: [
        {
          medioDePagoId: caja.medios["EFECTIVO"] as string,
          cuentaDeCobroId: null,
          importe: { moneda: "ARS", monto: datos.total },
        },
      ],
    },
  });
  const venderYCobrar = ({ e }: Empresa, pedido: ReturnType<typeof pedidoDeMostrador>) =>
    m.casos.venderYCobrar(e.gerente, pedido);

  /** ENTONCES: en qué cajas quedó cobrado un ticket (una sola vez, en la caja que se abrió). */
  const cajasDelCobro = async (ticketId: string): Promise<string[]> =>
    (
      await m.filas<{ caja_id: string }>(
        "select caja_id from cobranza_de_ticket where ticket_id::text = $1",
        [ticketId],
      )
    ).map((f) => f.caja_id);

  /** CUANDO se cierra la cuenta con esas líneas: abre la cuenta, agrega las líneas y la cierra con ese ejemplar (repetir el mismo `ejemplarId` es repetir la venta). */
  const venderYCerrar = async (
    { e }: Empresa,
    lineas: ReadonlyArray<
      Readonly<{ producto: string; cantidad: string; extra?: Record<string, unknown> }>
    >,
    ejemplarId: string = nuevoId(),
  ) => {
    const cuentaId = nuevoId();
    valorDe(await m.casos.abrirCuenta(e.gerente, { cuentaId, sucursalId: e.sucursal }));
    for (const l of lineas) {
      valorDe(
        await m.casos.agregarLinea(e.gerente, {
          cuentaId,
          lineaId: nuevoId(),
          productoId: l.producto,
          opcionIds: [],
          cantidad: l.cantidad,
          ...l.extra,
        }),
      );
    }
    return {
      cuentaId,
      ejemplarId,
      cerrar: () => m.casos.cerrarCuenta(e.gerente, { cuentaId, ejemplarId }),
    };
  };

  /** ENTONCES: la existencia (texto decimal exacto, en la unidad de stock) de un artículo en el depósito de venta de la empresa. */
  const existencia = ({ dep }: Empresa, articulo: string): Promise<string> =>
    existenciaDe(m.dueno, dep, articulo);

  /** ENTONCES: lo que salió del stock por esa venta (un ejemplar), por artículo y con signo, ordenado para comparar. */
  const salidasDeLaVenta = async (ejemplarId: string) => {
    const filas = await m.filas<{ articulo_id: string; cantidad: string }>(
      `select r.articulo_id, r.cantidad::text as cantidad from renglon_de_movimiento r
         join movimiento_de_stock s on s.id = r.movimiento_id
        where s.origen_tipo = 'EJEMPLAR_DE_TICKET' and s.origen_id = $1 and s.clase = 'SALIDA'
        order by r.articulo_id`,
      [ejemplarId],
    );
    return filas.map((f) => ({ articulo: f.articulo_id, cantidad: f.cantidad }));
  };

  /** ENTONCES: cuántos movimientos de salida dejó esa venta (una venta repetida no suma otro). */
  const movimientosDeSalida = (ejemplarId: string): Promise<number> =>
    m.contar(
      `select count(*) as n from movimiento_de_stock where origen_tipo = 'EJEMPLAR_DE_TICKET' and origen_id = $1 and clase = 'SALIDA'`,
      [ejemplarId],
    );

  /** ENTONCES: el total del ticket de ese ejemplar, texto decimal exacto en pesos. */
  const totalDelEjemplar = async (ejemplarId: string): Promise<string | undefined> =>
    (
      await m.filas<{ total: string }>(
        "select total::text as total from ticket_ejemplar where id = $1",
        [ejemplarId],
      )
    )[0]?.total;

  /**
   * ENTONCES, aislamiento: lo que la OTRA empresa ve del stock de `de`: nada de su depósito ni de sus artículos, y su intento de cargarle mercadería a ese depósito se rechaza
   * (la existencia de `de` queda igual: lo comprueba quien llama con `existencia`).
   */
  const queLaOtraEmpresaNoVeNiCambia = async (de: Empresa, otra: Empresa, articulo: Insumo) => {
    const suyas = valorDe(await consultas.existencias(otra.e.gerente)).existencias;
    const deElla = valorDe(
      await consultas.existencias(otra.e.gerente, { depositoId: de.dep }),
    ).existencias;
    const intento = await stock.registrarEntrada(otra.e.gerente, {
      clave: claveDeStock(),
      depositoId: de.dep,
      motivo: "COMPRA",
      renglones: [{ productoId: articulo.producto, cantidad: "1", unidadId: articulo.unidad }],
    });
    return {
      articulosAjenosQueVe: suyas.filter((f) => f.articuloId === articulo.articulo).length,
      depositoAjenoQueVe: deElla.length,
      intento,
    };
  };

  return {
    m,
    stock,
    empresa,
    insumo,
    ponerNombre,
    plato,
    opcionQueConsume,
    anulacion,
    movimientosDeAnulacion,
    cajaAbierta,
    pedidoDeMostrador,
    venderYCobrar,
    cajasDelCobro,
    venderYCerrar,
    existencia,
    salidasDeLaVenta,
    movimientosDeSalida,
    totalDelEjemplar,
    queLaOtraEmpresaNoVeNiCambia,
    cerrar: () => m.cerrar(),
  };
}

export type ElDado = Awaited<ReturnType<typeof armarElDado>>;
