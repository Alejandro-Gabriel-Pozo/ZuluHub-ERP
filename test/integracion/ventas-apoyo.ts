import { armarReglaDeFacturaACuenta } from "../../src/composicion/regla-de-factura-a-cuenta";
import { crearRepositoriosDeClientes } from "../../src/modulos/clientes/publico";
import { armarFacturasEnCuentaEnTx } from "../../src/composicion/facturas-en-cuenta";
import { crearRepositoriosDeReservas } from "../../src/modulos/reservas/publico";
import { crearRepositoriosDeTarifas } from "../../src/modulos/tarifas/publico";
import { crearRepositorioDeProductos, type CatalogoDb } from "../../src/modulos/catalogo/publico";
import {
  crearCuentaDeEstadiaDeVentas,
  crearHabitacionDelTicket,
} from "../../src/composicion/cuenta-de-estadia-de-ventas";
import { randomUUID } from "node:crypto";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA, type ReglasDeEmpresa } from "../../src/capacidades/permisos/empresa";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { crearFacturadorDeTickets } from "../../src/composicion/facturacion-de-tickets";
import { crearStockDeVentas } from "../../src/composicion/stock-de-ventas";
import { crearCuentaCorrienteDeVentas } from "../../src/composicion/cuenta-corriente-de-ventas";
import { armarTxDeSaldos } from "../../src/composicion/libro-de-saldos";
import { crearRepositoriosDeCuentaCorriente } from "../../src/modulos/cuenta_corriente/publico";
import { crearRepositoriosDeStock } from "../../src/modulos/stock/publico";
import {
  crearCasosDeUsoDeProduccion,
  crearRepositoriosDeProduccion,
} from "../../src/modulos/produccion/publico";
import { abrirSinMover } from "../../src/modulos/produccion/casos-de-uso/abrir-sin-mover";
import type { EntradaDeAbrirOrden } from "../../src/modulos/produccion/casos-de-uso/abrir-tipos";
import { traducir as traducirDeProduccion } from "../../src/modulos/produccion/casos-de-uso/comun";
import { crearCasosDeUsoDeCaja } from "../../src/modulos/caja/publico";
import {
  crearLecturasDeComprobantes,
  crearRepositorioDeCertificados,
  crearRepositorioDeComprobantes,
  crearRepositorioDeDatosFiscales,
  crearLecturaDelTope,
  crearRepositorioDeDomicilios,
  crearRepositorioDeEmisores,
  crearRepositorioDeIntentos,
  crearRepositorioDePuntosDeVenta,
  crearRepositorioDeSeries,
  type FiscalDb,
  type TopesDb,
} from "../../src/modulos/fiscal/publico";
import { crearCasosDeUsoDeCierre, crearConsultasDeCierre } from "../../src/modulos/cierre/publico";
import {
  aporteDeVentas,
  crearCasosDeUsoDeVentas,
  crearConsultasDeVentas,
} from "../../src/modulos/ventas/publico";
import { sucursalId, type SucursalId } from "../../src/primitivas/identificadores/marca";
import {
  comoEmpresa,
  crearBarrera,
  crearBaseAparte,
  crearEmpresaActiva,
  crearEntornoDePrueba,
  type TxDePrueba,
} from "./entorno";
import { opcionDeBase, grupoDeBase, precioDeBase, productoDeBase } from "./catalogo-apoyo";
import {
  crearAsignacionDeBase,
  crearMembresiaDeBase,
  crearPersonaDeBase,
  sucursalDe,
  type RolDePrueba,
} from "./fixtures-identidad";
import type { BaseDePruebas } from "./global";
import pg from "pg";
import { personaId } from "../../src/primitivas/identificadores/marca";
import { sufijoUnico } from "./unicos";

/**
 * Apoyo de las pruebas de integración de ventas (E4 fase A): una base propia, el entorno con `catalogo`, `ventas` y `cierre` ACTIVOS para
 * la empresa (los módulos reales están en desarrollo: se inyectan `reglas` con ventas y catálogo disponibles y la autorización suma los
 * módulos; el ROL y el ALCANCE salen de la base, como siempre), los casos de uso y consultas de ventas, los del cierre con el aporte de
 * ventas registrado, y atajos del dueño de la base (que evade RLS) solo para armar el escenario. Lo que se prueba pasa por el rol real.
 */
const AHORA = "2026-11-09T15:00:00Z"; // 12:00 en Argentina: jornada del 2026-11-09
export const FECHA_DE_NEGOCIO = "2026-11-09";

export const REGLAS_DE_PRUEBA: ReglasDeEmpresa = {
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    catalogo: { ...CATALOGO_DE_MODULOS.catalogo, estado: "disponible" },
    caja: { ...CATALOGO_DE_MODULOS.caja, estado: "disponible" },
    ventas: { ...CATALOGO_DE_MODULOS.ventas, estado: "disponible" },
    facturacion: { ...CATALOGO_DE_MODULOS.facturacion, estado: "disponible" },
  },
  permisos: PERMISOS_DE_EMPRESA,
};

/** Las mismas reglas con `stock` disponible (el módulo real está en desarrollo): lo que usa un mundo con stock cableado (E5-T12). */
export const REGLAS_DE_PRUEBA_CON_STOCK: ReglasDeEmpresa = {
  ...REGLAS_DE_PRUEBA,
  catalogo: {
    ...REGLAS_DE_PRUEBA.catalogo,
    stock: { ...CATALOGO_DE_MODULOS.stock, estado: "disponible" },
  },
};

/** Las mismas reglas con `stock` y `produccion` disponibles: lo que usa un mundo con ventas, stock y producción sobre la misma base (PRO-V). */
export const REGLAS_DE_PRUEBA_CON_PRODUCCION: ReglasDeEmpresa = {
  ...REGLAS_DE_PRUEBA_CON_STOCK,
  catalogo: {
    ...REGLAS_DE_PRUEBA_CON_STOCK.catalogo,
    produccion: { ...CATALOGO_DE_MODULOS.produccion, estado: "disponible" },
  },
};

/** Las reglas con `stock`, `clientes` y `cuenta_corriente` disponibles: un mundo con ventas, stock y cuenta corriente sobre la misma base (CC-5, venta a cuenta con descuento de stock). */
export const REGLAS_DE_PRUEBA_CON_STOCK_Y_CUENTA_CORRIENTE: ReglasDeEmpresa = {
  ...REGLAS_DE_PRUEBA_CON_STOCK,
  catalogo: {
    ...REGLAS_DE_PRUEBA_CON_STOCK.catalogo,
    clientes: { ...CATALOGO_DE_MODULOS.clientes, estado: "disponible" },
    cuenta_corriente: { ...CATALOGO_DE_MODULOS.cuenta_corriente, estado: "disponible" },
  },
};

/** Las mismas reglas con `clientes` y `cuenta_corriente` disponibles (el módulo real está en desarrollo): lo que usa un mundo con la cuenta corriente de clientes cableada (CC-2). */
export const REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE: ReglasDeEmpresa = {
  ...REGLAS_DE_PRUEBA,
  catalogo: {
    ...REGLAS_DE_PRUEBA.catalogo,
    clientes: { ...CATALOGO_DE_MODULOS.clientes, estado: "disponible" },
    cuenta_corriente: { ...CATALOGO_DE_MODULOS.cuenta_corriente, estado: "disponible" },
  },
};

export type EscenarioDeVentas = Readonly<{
  empresa: string;
  sucursal: SucursalId;
  otraSucursal: SucursalId;
  gerente: ContextoOperativo;
  administrador: ContextoOperativo;
  /** Un operador asignado SOLO a la sucursal principal. */
  operador: ContextoOperativo;
  personaDelOperador: string;
  /** Un producto vendible a $1000 sin variante ni opciones, con precio de la empresa. */
  producto: string;
}>;

export const conReservasDisponible = (reglas: ReglasDeEmpresa): ReglasDeEmpresa => ({
  ...reglas,
  catalogo: {
    ...reglas.catalogo,
    reservas: { ...CATALOGO_DE_MODULOS.reservas, estado: "disponible" },
  },
});

/** Los repositorios de Reservas (con tarifas y productos, como la `TxDeApp`) sobre la conexión de la transacción. */
const conReservas = (tx: TxDePrueba): TxDePrueba =>
  ({
    ...tx,
    ...crearRepositoriosDeClientes(tx.db),
    ...crearRepositoriosDeReservas(tx.db),
    ...crearRepositoriosDeTarifas(tx.db),
    tiposPorSucursal: crearRepositoriosDeReservas(tx.db).tiposDeHabitacion,
    facturasEnCuenta: armarFacturasEnCuentaEnTx(tx.db),
    productos: crearRepositorioDeProductos(tx.db.withTables<CatalogoDb>()),
  }) as TxDePrueba;

export async function montarVentas(
  base: BaseDePruebas,
  opciones: Readonly<{
    conexiones?: number;
    /**
     * E1-T3: arma también los repositorios de fiscal sobre la MISMA conexión (como la `TxDeApp` real) y le da a ventas el facturador real de
     * la composición. Sin esto, ventas queda sin facturador (`FACTURACION_NO_DISPONIBLE`).
     */
    facturacion?: boolean;
    /** Envuelve la transacción compuesta (para inyectar una falla después de fiscal). */
    ajustarTx?: (tx: TxDePrueba) => TxDePrueba;
    /**
     * E5-T12: arma también los repositorios de stock sobre la MISMA conexión (como la `TxDeApp` real), le da a ventas el puerto de stock real de la
     * composición y deja el módulo `stock` ACTIVO para la empresa (`apagarStock`/`encenderStock` lo cambian en medio de una prueba). Sin esto, ventas
     * queda sin puerto de stock y no llama a nada.
     */
    stock?: boolean;
    /** CC-2: arma también la ficha y el libro de saldos sobre la MISMA conexión, le da a ventas el puerto de la cuenta corriente y deja `clientes` y `cuenta_corriente` ACTIVOS para la empresa. */
    cuentaCorriente?: boolean;
    /** DEC-RES-101: arma también Reservas sobre la MISMA conexión, deja `reservas` ACTIVO y le da a ventas el puerto de la cuenta de la estadía. */
    habitaciones?: boolean;
    /** PRO-V: con `stock: true`, arma también los repositorios de producción sobre la MISMA conexión, deja el módulo `produccion` activo y devuelve sus casos de uso (`produccion`). */
    produccion?: boolean;
  }> = {},
) {
  let stockActivo = opciones.stock === true;
  const propia = await crearBaseAparte(base);
  let barrera: () => Promise<void> = () => Promise.resolve();
  const conFiscal = (tx: TxDePrueba): TxDePrueba => {
    if (opciones.facturacion !== true) return tx;
    const fiscal = tx.db.withTables<FiscalDb>();
    return {
      ...tx,
      emisores: crearRepositorioDeEmisores(fiscal),
      domicilios: crearRepositorioDeDomicilios(fiscal),
      topeDeConsumidorFinal: crearLecturaDelTope(tx.db.withTables<TopesDb>()),
      datosFiscales: crearRepositorioDeDatosFiscales(fiscal),
      puntosDeVenta: crearRepositorioDePuntosDeVenta(fiscal),
      series: crearRepositorioDeSeries(fiscal),
      comprobantes: crearRepositorioDeComprobantes(fiscal),
      intentos: crearRepositorioDeIntentos(fiscal),
      lecturas: crearLecturasDeComprobantes(fiscal),
      certificados: crearRepositorioDeCertificados(fiscal),
    } as TxDePrueba;
  };
  const conStock = (tx: TxDePrueba): TxDePrueba =>
    opciones.stock === true
      ? {
          ...tx,
          ...crearRepositoriosDeStock(tx.db),
          ...(opciones.produccion === true ? crearRepositoriosDeProduccion(tx.db) : {}),
        }
      : tx;
  const conCuentaCorriente = (tx: TxDePrueba): TxDePrueba => {
    if (opciones.cuentaCorriente !== true) return tx;
    const { asientos, imputaciones, saldos } = armarTxDeSaldos(tx.db);
    return {
      ...tx,
      ...crearRepositoriosDeCuentaCorriente(tx.db),
      asientos,
      imputaciones,
      saldos,
    } as TxDePrueba;
  };
  const conHabitaciones = (tx: TxDePrueba): TxDePrueba =>
    opciones.habitaciones === true ? conReservas(tx) : tx;
  /** La regla de «factura a cuenta» de la composición, sobre la transacción ya armada; sin cuenta corriente montada, no frena. */
  const conReglaDeFactura = (tx: TxDePrueba): TxDePrueba => {
    const armada: TxDePrueba = {
      ...tx,
      facturaACuenta:
        opciones.cuentaCorriente === true
          ? armarReglaDeFacturaACuenta(() => armada as never)
          : { exigir: () => Promise.resolve({ ok: true as const, valor: null }) },
    } as TxDePrueba;
    return armada;
  };
  const entorno = crearEntornoDePrueba(propia.base, opciones.conexiones ?? 12, (base0) => {
    const tx = (opciones.ajustarTx ?? ((t: TxDePrueba) => t))(
      conReglaDeFactura(conHabitaciones(conCuentaCorriente(conStock(conFiscal(base0))))),
    );
    let primera = true;
    return {
      ...tx,
      autorizacion: {
        ...tx.autorizacion,
        delActor: async (contexto) => {
          const datos = await tx.autorizacion.delActor(contexto);
          if (primera) {
            primera = false;
            await barrera();
          }
          return datos.rol === null
            ? datos
            : {
                ...datos,
                modulosActivados: [
                  ...datos.modulosActivados,
                  "catalogo",
                  "ventas",
                  "cierre",
                  "caja",
                  "facturacion",
                  ...(stockActivo ? ["stock"] : []),
                  ...(opciones.produccion === true ? ["produccion"] : []),
                  ...(opciones.cuentaCorriente === true ? ["clientes", "cuenta_corriente"] : []),
                  ...(opciones.habitaciones === true ? ["reservas"] : []),
                ],
                modulosHabilitados: [
                  ...datos.modulosHabilitados,
                  "catalogo",
                  "ventas",
                  "cierre",
                  "caja",
                  "facturacion",
                  ...(stockActivo ? ["stock"] : []),
                  ...(opciones.produccion === true ? ["produccion"] : []),
                  ...(opciones.cuentaCorriente === true ? ["clientes", "cuenta_corriente"] : []),
                  ...(opciones.habitaciones === true ? ["reservas"] : []),
                ],
              };
        },
      },
    };
  });
  const dueno = new pg.Client({ connectionString: propia.base.dueno });
  await dueno.connect();
  const reglasSinReservas =
    opciones.cuentaCorriente === true
      ? opciones.stock === true
        ? REGLAS_DE_PRUEBA_CON_STOCK_Y_CUENTA_CORRIENTE
        : REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE
      : opciones.produccion === true
        ? REGLAS_DE_PRUEBA_CON_PRODUCCION
        : opciones.stock === true
          ? REGLAS_DE_PRUEBA_CON_STOCK
          : REGLAS_DE_PRUEBA;
  const reglas: ReglasDeEmpresa =
    opciones.habitaciones === true ? conReservasDisponible(reglasSinReservas) : reglasSinReservas;
  const facturador = opciones.facturacion === true ? crearFacturadorDeTickets(reglas) : undefined;
  const casos = crearCasosDeUsoDeVentas({
    transacciones: entorno,
    reglas,
    ...(facturador === undefined ? {} : { facturador }),
    ...(opciones.stock === true ? { stock: crearStockDeVentas(reglas) } : {}),
    ...(opciones.cuentaCorriente === true
      ? { cuentaCorriente: crearCuentaCorrienteDeVentas(reglas) }
      : {}),
    ...(opciones.habitaciones === true ? { cuentaDeEstadia: crearCuentaDeEstadiaDeVentas() } : {}),
  });
  const consultas = crearConsultasDeVentas({
    transacciones: entorno,
    reglas,
    ...(facturador === undefined ? {} : { facturador }),
    ...(opciones.habitaciones === true ? { habitacionDelTicket: crearHabitacionDelTicket() } : {}),
  });
  const produccion =
    opciones.produccion === true
      ? crearCasosDeUsoDeProduccion({ transacciones: entorno as never, reglas })
      : null;
  /**
   * Una orden de producción ABIERTA y sin movimientos, como las que dejaba `abrirOrden` antes de DEC-PRO-107 (hoy abrir da entrada a la tanda y la deja CERRADA). Sirve para armar la orden de partida de
   * las pruebas de cerrar; usa la misma función interna que `abrirOrden` (`abrirSinMover`), sin copiar su lógica.
   */
  const ordenAbiertaDeLaVersionAnterior = async (
    contexto: ContextoOperativo,
    entrada: EntradaDeAbrirOrden,
  ) => {
    const r = traducirDeProduccion(
      await entorno.ejecutar({ contexto }, (tx) =>
        abrirSinMover(
          tx as never,
          contexto,
          { transacciones: entorno as never, reglas },
          entrada,
          "LEGADO",
        ),
      ),
    );
    return r.ok ? { ok: true as const, valor: r.valor.salida } : r;
  };
  const caja = crearCasosDeUsoDeCaja({ transacciones: entorno, reglas });
  const cierre = crearCasosDeUsoDeCierre({
    transacciones: entorno,
    reglas,
    aportes: [aporteDeVentas],
  });
  const consultasDeCierre = crearConsultasDeCierre({
    transacciones: entorno,
    reglas,
    aportes: [aporteDeVentas],
  });

  const miembro = async (empresa: string, rol: RolDePrueba) => {
    const p = await crearPersonaDeBase(dueno);
    await crearMembresiaDeBase(dueno, empresa, p.id, rol);
    return p.id;
  };

  /** Un producto vendible con precio de la empresa (vigente desde antes de `AHORA`). */
  const productoVendible = async (
    empresa: string,
    precio: string | null,
    datos: Parameters<typeof productoDeBase>[2] = {},
  ) => {
    const id = await productoDeBase(dueno, empresa, datos);
    await precioDeBase(dueno, { empresa, producto: id, precio, desde: "2026-01-01T00:00:00Z" });
    return id;
  };

  const escenario = async (): Promise<EscenarioDeVentas> => {
    const e = await crearEmpresaActiva(entorno);
    const sucursal = sucursalId(await sucursalDe(dueno, e.empresa));
    const { rows } = await dueno.query<{ id: string }>(
      "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
      [e.empresa],
    );
    const otra = sucursalId(rows[0]?.id as string);
    const gerente = personaId(await miembro(e.empresa, "GERENTE"));
    const administrador = personaId(await miembro(e.empresa, "ADMINISTRADOR"));
    const operador = personaId(await miembro(e.empresa, "OPERADOR"));
    await crearAsignacionDeBase(dueno, e.empresa, operador, sucursal);
    const ahora = new Date(AHORA);
    return {
      empresa: e.empresa,
      sucursal,
      otraSucursal: otra,
      gerente: { ...comoEmpresa(e.empresa, gerente), ahora },
      administrador: { ...comoEmpresa(e.empresa, administrador), ahora },
      operador: { ...comoEmpresa(e.empresa, operador), ahora },
      personaDelOperador: operador,
      producto: await productoVendible(e.empresa, "1000"),
    };
  };

  /**
   * Una caja con sesión ABIERTA en la sucursal (la apertura es el caso de uso real de caja: jornada, sesión y fondo) y los medios de la empresa.
   * Con la hora de `contexto.ahora` fija la jornada de la sesión.
   */
  const cajaAbierta = async (
    e: EscenarioDeVentas,
    opciones: Readonly<{
      sucursal?: SucursalId;
      contexto?: ContextoOperativo;
      fondo?: string;
    }> = {},
  ) => {
    const sucursal = opciones.sucursal ?? e.sucursal;
    const { rows } = await dueno.query<{ id: string }>(
      "insert into caja (empresa_id, sucursal_id, nombre) values ($1, $2, $3) returning id",
      [e.empresa, sucursal, `Caja ${sufijoUnico()}`],
    );
    const cajaId = rows[0]?.id as string;
    const medios: Record<string, string> = {};
    for (const tipo of ["EFECTIVO", "TARJETA_DEBITO", "TRANSFERENCIA", "QR"]) {
      await dueno.query(
        "insert into medio_de_pago (empresa_id, tipo) values ($1, $2) on conflict do nothing",
        [e.empresa, tipo],
      );
      medios[tipo] = (
        await dueno.query<{ id: string }>(
          "select id from medio_de_pago where empresa_id = $1 and tipo = $2 and nombre is null",
          [e.empresa, tipo],
        )
      ).rows[0]?.id as string;
    }
    const sesion = valorDe(
      await caja.abrirSesion(opciones.contexto ?? e.gerente, {
        claveDeIdempotencia: nuevaClave(),
        sucursalId: sucursal,
        cajaId,
        fondoInicial: { moneda: "ARS", monto: opciones.fondo ?? "0.00" },
      }),
    );
    return { cajaId, sesionId: sesion.sesionId, fechaDeNegocio: sesion.fechaDeNegocio, medios };
  };

  /**
   * VFCP-9: la caja con que se cobró un ticket (la de su cobranza), o `undefined` si no está cobrado. Anular un ticket COBRADO devuelve el dinero y pide esa caja abierta: las pruebas que
   * anulan un cobrado la pasan por acá (la sesión del cobro sigue abierta).
   */
  const cajaDelCobro = async (ticketId: string): Promise<string | undefined> =>
    (
      await dueno.query<{ caja_id: string }>(
        "select caja_id from cobranza_de_ticket where ticket_id::text = $1",
        [ticketId],
      )
    ).rows[0]?.caja_id;

  const filas = async <T extends Record<string, unknown> = Record<string, unknown>>(
    texto: string,
    p: unknown[] = [],
  ) => (await dueno.query<T>(texto, p)).rows;
  const contar = async (texto: string, p: unknown[] = []) =>
    Number((await filas<{ n: string }>(texto, p))[0]?.n);
  const auditoria = (empresa: string, accion?: string) =>
    filas(
      `select accion, actor_persona_id, entidad, entidad_id, antes, despues from auditoria_empresa
        where empresa_id = $1 and ($2::text is null or accion = $2) order by id`,
      [empresa, accion ?? null],
    );

  return {
    propia,
    entorno,
    dueno,
    casos,
    consultas,
    /** Los casos de uso de producción (solo con `produccion: true`). */
    produccion,
    ordenAbiertaDeLaVersionAnterior,
    reglas,
    caja,
    cajaAbierta,
    cajaDelCobro,
    cierre,
    consultasDeCierre,
    escenario,
    productoVendible,
    grupoDeBase: (empresa: string, producto: string, datos?: Parameters<typeof grupoDeBase>[3]) =>
      grupoDeBase(dueno, empresa, producto, datos),
    opcionDeBase: (
      empresa: string,
      producto: string,
      grupo: string,
      datos?: Parameters<typeof opcionDeBase>[4],
    ) => opcionDeBase(dueno, empresa, producto, grupo, datos),
    precio: (datos: Parameters<typeof precioDeBase>[1]) => precioDeBase(dueno, datos),
    filas,
    contar,
    auditoria,
    /** Apaga o enciende el módulo `stock` para la autorización (queda «no activo» / activo): el rol y la base siguen igual. */
    apagarStock: () => {
      stockActivo = false;
    },
    encenderStock: () => {
      stockActivo = true;
    },
    armarBarrera: (participantes: number) => {
      barrera = crearBarrera(participantes);
    },
    soltarBarrera: () => {
      barrera = () => Promise.resolve();
    },
    cerrar: async () => {
      await dueno.end();
      await entorno.cerrar();
      await propia.destruir();
    },
  };
}

export type MundoDeVentas = Awaited<ReturnType<typeof montarVentas>>;

/** Un `ok` esperado: si falla, el mensaje dice por qué (los errores son datos, no excepciones). */
export function valorDe<T, E>(r: Readonly<{ ok: true; valor: T } | { ok: false; error: E }>): T {
  if (!r.ok) throw new Error(`se esperaba ok y vino ${JSON.stringify(r.error)}`);
  return r.valor;
}

/** Un id nuevo: lo que manda la pantalla (idempotencia) al crear algo. */
export const nuevoId = (): string => randomUUID();
export const nuevaClave = (): string => `clave-${randomUUID()}`;

/** Abre una cuenta y le agrega una línea del producto (atajo de las pruebas). */
export async function cuentaConLinea(
  m: MundoDeVentas,
  e: EscenarioDeVentas,
  contexto: ContextoOperativo = e.gerente,
  cantidad = "1",
) {
  const cuenta = nuevoId();
  valorDe(await m.casos.abrirCuenta(contexto, { cuentaId: cuenta, sucursalId: e.sucursal }));
  const linea = nuevoId();
  valorDe(
    await m.casos.agregarLinea(contexto, {
      cuentaId: cuenta,
      lineaId: linea,
      productoId: e.producto,
      opcionIds: [],
      cantidad,
    }),
  );
  return { cuenta, linea };
}
