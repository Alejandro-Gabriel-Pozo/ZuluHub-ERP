import {
  crearCasosDeUsoDeStock,
  crearConsultasDeStock,
  type CasosDeUsoDeStock,
  type TxDeStock,
} from "../../src/modulos/stock/publico";
import type { Transacciones } from "../../src/puertos/transacciones";
import { crearStockDeVentas } from "../../src/composicion/stock-de-ventas";
import { personaId } from "../../src/primitivas/identificadores/marca";
import { cerrarYCobrarEnTx } from "../../src/modulos/ventas/publico";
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

type CierreDeCuenta = Parameters<MundoDeVentas["casos"]["cerrarCuenta"]>[1];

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
  const anulacion = (
    { e }: Empresa,
    venta: Readonly<{ ticketId: string; ejemplarId: string }>,
    caja?: CajaAbierta,
  ) => {
    const entrada = {
      ...(caja === undefined ? {} : { cajaId: caja.cajaId }),
      claveIdempotencia: nuevaClave(),
      ticketId: venta.ticketId,
      ejemplarBaseId: venta.ejemplarId,
      ejemplarNuevoId: nuevoId(),
      motivo: "Error del cajero",
      sucursalDeTrabajo: e.sucursal,
    };
    return () => m.casos.anularTicket(e.gerente, entrada);
  };

  /** DADO el control de existencia negativa de la empresa en esa política: AVISAR frena la venta que deja el stock en negativo hasta que alguien confirme; PERMITIR la deja pasar. */
  const fijarPoliticaDeStockNegativo = ({ e }: Empresa, nivel: "PERMITIR" | "AVISAR") =>
    m.dueno.query(
      `insert into nivel_de_control (empresa_id, sucursal_id, control, nivel) values ($1, null, 'stock.existencia_negativa', $2)
       on conflict on constraint nivel_de_control_uk do update set nivel = excluded.nivel`,
      [e.empresa, nivel],
    );

  /**
   * DADO la milanesa napolitana del restaurante con stock: 200 g de nalga y 1 huevo por milanesa, a $2000, con esa existencia en el depósito de venta. Es el plato de los escenarios de
   * caja (cobro, repetición, anulación, cierre).
   */
  const milanesaConStock = async (
    empresa: Empresa,
    existencia: Readonly<{ nalga: string; huevos: string }>,
  ) => {
    const nalga = await insumo(empresa, {
      existencia: existencia.nalga,
      unidad: "GRAMO",
      nombre: "Nalga",
    });
    const huevo = await insumo(empresa, { existencia: existencia.huevos, nombre: "Huevo" });
    const milanesa = await plato(empresa, {
      nombre: "Milanesa napolitana",
      precio: "2000",
      receta: [
        [nalga, "200"],
        [huevo, "1"],
      ],
    });
    return { nalga, huevo, milanesa };
  };

  /**
   * CUANDO se cobra una mesa ya cargada con dos medios (o los que sean): cierra la cuenta y cobra en el mismo acto, con stock (el camino de `cerrarYCobrarEnTx`, como lo usa la mesa).
   * Repetir el mismo pedido es el doble clic o el reintento por un corte de red. `partes`: tipo de medio e importe (texto decimal); suman `total`.
   */
  const pedidoDeCobroDeMesa = (
    { e }: Empresa,
    caja: CajaAbierta,
    cuentaId: string,
    total: string,
    partes: ReadonlyArray<readonly [tipo: "EFECTIVO" | "TARJETA_DEBITO" | "QR", importe: string]>,
  ) => {
    const entrada = {
      claveIdempotencia: nuevaClave(),
      cuentaId,
      ejemplarId: nuevoId(),
      totalEsperado: { moneda: "ARS", monto: total },
      cobro: {
        cajaId: caja.cajaId,
        cobros: partes.map(([tipo, importe]) => ({
          medioDePagoId: caja.medios[tipo] as string,
          cuentaDeCobroId: null,
          importe: { moneda: "ARS", monto: importe },
        })),
      },
    };
    const cobrar = () =>
      m.entorno.ejecutar({ contexto: e.gerente, reintentos: 20 }, (tx) =>
        cerrarYCobrarEnTx(tx, e.gerente, personaId(e.gerente.personaId as string), entrada, {
          stock: crearStockDeVentas(REGLAS_DE_PRUEBA_CON_STOCK),
        }),
      );
    return { ejemplarId: entrada.ejemplarId, cobrar };
  };

  /** ENTONCES: lo cobrado en la sesión de caja, por tipo de medio (texto decimal). */
  const cobradoPorMedio = async (caja: CajaAbierta): Promise<Record<string, string>> => {
    const filas = await m.filas<{ tipo: string; total: string }>(
      `select mp.tipo, sum(mc.importe)::text as total
         from movimiento_caja mc join medio_de_pago mp on mp.id = mc.medio_de_pago_id
        where mc.sesion_id = $1 and mc.clase = 'COBRO' group by mp.tipo order by mp.tipo`,
      [caja.sesionId],
    );
    return Object.fromEntries(filas.map((f) => [f.tipo, f.total]));
  };

  /** ENTONCES: lo que debería haber en la caja de la sesión (fondo + cobros − devoluciones), en pesos. */
  const esperadoDeLaCaja = async (caja: CajaAbierta): Promise<string> =>
    (
      await m.filas<{ n: string }>(
        "select coalesce(sum(importe), 0)::text as n from movimiento_caja where sesion_id = $1",
        [caja.sesionId],
      )
    )[0]?.n ?? "0";

  /** ENTONCES: cuántos cobros tiene la sesión de caja (un cobro repetido no suma otro). */
  const cobrosDeLaCaja = (caja: CajaAbierta): Promise<number> =>
    m.contar("select count(*) as n from movimiento_caja where sesion_id = $1 and clase = 'COBRO'", [
      caja.sesionId,
    ]);

  /** ENTONCES: lo devuelto a los clientes por una cobranza, por tipo de medio (sin las devoluciones anuladas). */
  const devueltoPorMedio = async (ticketId: string): Promise<Record<string, string>> => {
    const filas = await m.filas<{ tipo: string; total: string }>(
      `select mp.tipo, sum(d.importe)::text as total
         from movimiento_de_dinero d
         join movimiento_caja mc on mc.id = d.movimiento_id
         join medio_de_pago mp on mp.id = mc.medio_de_pago_id
         join cobranza_de_ticket cb on cb.id = d.devuelve_origen_id
        where cb.ticket_id = $1
          and not exists (select 1 from movimiento_caja a where a.anula_a = d.movimiento_id and a.clase = 'ANULACION')
        group by mp.tipo order by mp.tipo`,
      [ticketId],
    );
    return Object.fromEntries(filas.map((f) => [f.tipo, f.total]));
  };

  /** ENTONCES, trazabilidad: quién y cuándo dejó cada registro de auditoría de esa acción en la empresa. */
  const quienYCuando = ({ e }: Empresa, accion: string) =>
    m.filas<{ actor_persona_id: string; creado_en: Date }>(
      "select actor_persona_id, creado_en from auditoria_empresa where empresa_id = $1 and accion = $2 order by id",
      [e.empresa, accion],
    );

  /** ENTONCES: todo lo que una venta escribe en ventas, caja, stock y auditoría, contado (si algo la frena, no cambia ni una fila). */
  const lasEscrituras = async ({ e }: Empresa) => ({
    cuentasCerradas: await m.contar(
      "select count(*) as n from cuenta_consumo where empresa_id = $1 and estado = 'CERRADA'",
      [e.empresa],
    ),
    tickets: await m.contar("select count(*) as n from ticket where empresa_id = $1", [e.empresa]),
    movimientosDeCaja: await m.contar(
      "select count(*) as n from movimiento_caja where empresa_id = $1",
      [e.empresa],
    ),
    movimientosDeStock: await m.contar(
      "select count(*) as n from movimiento_de_stock where empresa_id = $1",
      [e.empresa],
    ),
    auditoria: await m.contar("select count(*) as n from auditoria_empresa where empresa_id = $1", [
      e.empresa,
    ]),
  });

  /** ENTONCES: quién registró la salida o la devolución de stock de esa venta. */
  const quienMovioElStock = async (ejemplarId: string, clase: "SALIDA" | "ANULACION") =>
    (
      await m.filas<{ registrado_por: string }>(
        `select registrado_por from movimiento_de_stock where origen_tipo = 'EJEMPLAR_DE_TICKET' and origen_id = $1 and clase = $2`,
        [ejemplarId, clase],
      )
    ).map((f) => f.registrado_por);

  /**
   * CUANDO pasa el tiempo: la misma empresa vista a esa hora (instante en UTC; Argentina es UTC−3, así que 23:50 del 09/11 allá es `2026-11-10T02:50:00Z` y 00:10 del 10/11 es
   * `2026-11-10T03:10:00Z`). Todo lo que se haga con la empresa devuelta (abrir caja, vender, cerrar, cobrar, anular) corre a esa hora.
   */
  const aLas = (empresa: Empresa, instanteUtc: string): Empresa => ({
    ...empresa,
    e: { ...empresa.e, gerente: { ...empresa.e.gerente, ahora: new Date(instanteUtc) } },
  });

  /**
   * CUANDO el mozo atiende una mesa en varias rondas: abre la cuenta y devuelve cómo pedir (cada pedido es una línea nueva) y cómo anular una línea (el mozo se equivocó). La cuenta
   * queda abierta: se cobra con `pedidoDeCobroDeMesa`.
   */
  const abrirMesa = async ({ e }: Empresa) => {
    const cuentaId = nuevoId();
    valorDe(await m.casos.abrirCuenta(e.gerente, { cuentaId, sucursalId: e.sucursal }));
    return {
      cuentaId,
      pedir: async (producto: string, cantidad: string): Promise<string> => {
        const lineaId = nuevoId();
        valorDe(
          await m.casos.agregarLinea(e.gerente, {
            cuentaId,
            lineaId,
            productoId: producto,
            opcionIds: [],
            cantidad,
          }),
        );
        return lineaId;
      },
      anularLinea: async (lineaId: string): Promise<void> => {
        valorDe(
          await m.casos.anularLinea(e.gerente, {
            cuentaId,
            lineaId,
            motivo: "Se equivocó el mozo",
          }),
        );
      },
    };
  };

  /** ENTONCES: el día de negocio en que quedó la salida de stock de esa venta (texto `AAAA-MM-DD`). */
  const diaDeLaSalida = async (ejemplarId: string): Promise<string[]> =>
    (
      await m.filas<{ dia: string }>(
        `select fecha_negocio::text as dia from movimiento_de_stock where origen_tipo = 'EJEMPLAR_DE_TICKET' and origen_id = $1 and clase = 'SALIDA'`,
        [ejemplarId],
      )
    ).map((f) => f.dia);

  /** ENTONCES: los tickets (ids) de la jornada de la sucursal en ese día de negocio, como los lista la pantalla de tickets del día. */
  const ticketsDelDia = async ({ e }: Empresa, fechaNegocio: string): Promise<string[]> =>
    valorDe(
      await m.consultas.listarTickets(e.gerente, { sucursalId: e.sucursal, fechaNegocio }),
    ).map((t) => t.ticketId);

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
    datos: Readonly<{
      producto: string;
      cantidad: string;
      total: string;
      varianteId?: string;
      /** Cómo se paga (tipo de medio e importe; suman `total`). Sin esto, todo en efectivo. */
      medios?: ReadonlyArray<
        readonly [tipo: "EFECTIVO" | "TARJETA_DEBITO" | "QR", importe: string]
      >;
    }>,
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
      cobros: (datos.medios ?? [["EFECTIVO", datos.total]]).map(([tipo, importe]) => ({
        medioDePagoId: caja.medios[tipo] as string,
        cuentaDeCobroId: null,
        importe: { moneda: "ARS", monto: importe },
      })),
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
      cerrar: (extra: Pick<CierreDeCuenta, "confirmaciones"> = {}) =>
        m.casos.cerrarCuenta(e.gerente, { cuentaId, ejemplarId, ...extra }),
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
    aLas,
    abrirMesa,
    diaDeLaSalida,
    ticketsDelDia,
    fijarPoliticaDeStockNegativo,
    milanesaConStock,
    pedidoDeCobroDeMesa,
    cobradoPorMedio,
    esperadoDeLaCaja,
    cobrosDeLaCaja,
    devueltoPorMedio,
    quienYCuando,
    lasEscrituras,
    quienMovioElStock,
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
