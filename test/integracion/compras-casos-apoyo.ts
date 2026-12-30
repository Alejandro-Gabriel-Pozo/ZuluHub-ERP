import { codigoAlAzar, crearStockFalso } from "./carta-publica-apoyo";
import { randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA, type ReglasDeEmpresa } from "../../src/capacidades/permisos/empresa";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import type { TransaccionesDePostgres } from "../../src/adaptadores/postgres/transacciones";
import { armarAnonimizacionDePartesEnTx } from "../../src/composicion/anonimizacion-de-partes";
import { armarLecturasDeLaVentaSaldada } from "../../src/composicion/saldado-de-ventas";
import { crearControlDeStockParaComprar } from "../../src/composicion/control-de-stock-para-comprar";
import { crearAlmacenFalso } from "../../src/adaptadores/r2/almacen-falso";
import { crearEgresoDeCaja } from "../../src/composicion/egreso-de-caja";
import { crearIngresoDeCaja } from "../../src/composicion/ingreso-de-caja";
import { crearSalidasParaCompras } from "../../src/composicion/salidas-para-compras";
import { crearSalidasDelInformeDeGasto } from "../../src/composicion/salidas-del-informe-de-gasto";
import { armarTxDeSaldos } from "../../src/composicion/libro-de-saldos";
import { crearIvaDeLaEmpresa } from "../../src/composicion/iva-de-la-empresa";
import { crearLibroDeProveedores } from "../../src/composicion/libro-de-proveedores";
import { crearLibroDeReintegros } from "../../src/composicion/reintegro-en-el-libro";
import { crearCasosDeUsoDeCaja } from "../../src/modulos/caja/publico";
import { versionVigente } from "../../src/modulos/fiscal/publico";
import {
  crearRepositorioDeDatosFiscales,
  crearRepositorioDeEmisores,
  type FiscalDb,
} from "../../src/modulos/fiscal/publico";
import { crearCasosDeUsoDeCatalogo } from "../../src/modulos/catalogo/publico";
import {
  crearCasosDeUsoDeClientes,
  crearRepositoriosDeClientes,
  type RepositoriosDeClientes,
} from "../../src/modulos/clientes/publico";
import {
  crearCasosDeUsoDeCompras,
  type CondicionDeIvaDeLaEmpresa,
  crearConsultasDeCompras,
  crearRepositoriosDeCompras,
  type RepositoriosDeCompras,
  type TxDeCompras,
} from "../../src/modulos/compras/publico";
import {
  crearCasosDeUsoDeStock,
  crearPuertosDeStock,
  crearRepositoriosDeStock,
  type RepositoriosDeStock,
} from "../../src/modulos/stock/publico";
import {
  personaId,
  sucursalId,
  type EmpresaId,
  type PersonaId,
  type SucursalId,
} from "../../src/primitivas/identificadores/marca";
import { productoDeBase, type ClaseDeUsoDePrueba } from "./catalogo-apoyo";
import {
  comoEmpresa,
  crearBarrera,
  crearBaseAparte,
  crearEmpresaActiva,
  crearEntornoDePrueba,
  type TxDePrueba,
} from "./entorno";
import {
  crearAsignacionDeBase,
  crearMembresiaDeBase,
  crearPersonaDeBase,
  sucursalDe,
  type RolDePrueba,
} from "./fixtures-identidad";
import type { BaseDePruebas } from "./global";
import { articuloDeBase, depositoDeBase, existenciaDe } from "./stock-apoyo";
import { sufijoUnico } from "./unicos";
import { nombreDeLetrasUnico } from "./unicos";

/**
 * Apoyo de las pruebas de integración de los casos de uso de compras (E9): las dependencias REALES sobre una base propia (SERIALIZABLE aborta por falsos
 * positivos cuando otros archivos escriben las mismas tablas), con los módulos `catalogo`, `stock` y `compras` ACTIVOS para la empresa de prueba (el módulo
 * `compras` real está `en_desarrollo` hasta T12: se inyectan `reglas` con `compras` disponible y la autorización suma los módulos; el ROL y el ALCANCE salen
 * de la base, como siempre). Lo que se prueba pasa por el rol real de la aplicación y por los casos de uso; el SQL del dueño solo arma el escenario.
 */

const REGLAS_DE_PRUEBA: ReglasDeEmpresa = {
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    catalogo: { ...CATALOGO_DE_MODULOS.catalogo, estado: "disponible" },
    stock: { ...CATALOGO_DE_MODULOS.stock, estado: "disponible" },
    compras: { ...CATALOGO_DE_MODULOS.compras, estado: "disponible" },
    caja: { ...CATALOGO_DE_MODULOS.caja, estado: "disponible" },
  },
  permisos: PERMISOS_DE_EMPRESA,
};

export type EscenarioDeCompras = Readonly<{
  empresa: string;
  empresaId: EmpresaId;
  /** La sucursal que trae la empresa de prueba («Casa central») y otra más («Norte»). */
  sucursal: SucursalId;
  otraSucursal: SucursalId;
  gerente: ContextoOperativo;
  administrador: ContextoOperativo;
  /** Asignado a «Casa central»: carga compras y facturas, no paga ni anula. */
  operador: ContextoOperativo;
  personaDelGerente: PersonaId;
  personaDelOperador: PersonaId;
}>;

type TxDePruebaConCompras = TxDePrueba &
  RepositoriosDeStock &
  RepositoriosDeClientes &
  ReturnType<typeof armarAnonimizacionDePartesEnTx> &
  RepositoriosDeCompras;

/** Los repositorios del libro sobre la conexión de la transacción (la auditoría ya la trae la `Tx` base). */
function piezasDelLibro(db: Parameters<typeof armarTxDeSaldos>[0]) {
  const { asientos, imputaciones, saldos } = armarTxDeSaldos(db);
  return { asientos, imputaciones, saldos };
}

export async function montarCompras(
  base: BaseDePruebas,
  opciones: Readonly<{ reglas?: ReglasDeEmpresa; conexiones?: number }> = {},
) {
  const propia = await crearBaseAparte(base);
  /** El alcance de sucursales que la base le da a cada rol (TODAS a gerente y administrador); una prueba lo fija acá. */
  const alcances = new Map<string, readonly SucursalId[]>();
  /** Módulos que la autorización deja de sumar (para probar el módulo apagado). */
  const sinModulos = new Set<string>();
  /** Perillas que los derechos de uso muestran ENCENDIDAS (el plan de las pruebas no las enciende: ninguna empresa tiene extras). */
  const perillasEncendidas = new Set<string>();
  /** La barrera de la ronda en curso: cada transacción espera tras leer su autorización hasta que llegaron todas. */
  let barrera: () => Promise<void> = () => Promise.resolve();
  /** Una falla inyectada en un punto de «Comprar y recibir» (para probar que no queda nada a medias). */
  let falla:
    "oferta" | "lineas" | "libro" | "libro-pago" | "libro-nota" | "ajuste" | "marca" | null = null;
  let condicionDeIva: CondicionDeIvaDeLaEmpresa | null = "RESPONSABLE_INSCRIPTO";
  const ivaReal = crearIvaDeLaEmpresa();
  /** Las versiones confirmadas de la condición de la empresa (COM-03b), con su vigencia; `null`: la condición de siempre rige para cualquier fecha. */
  /** `true`: la condición sale de los datos fiscales REALES de la base (el adaptador de la composición), no de la línea de tiempo falsa. */
  let condicionReal = false;
  let lineaDeCondiciones:
    | readonly Readonly<{
        numero: number;
        vigenteDesde: Date;
        condicion: CondicionDeIvaDeLaEmpresa;
      }>[]
    | null = null;
  /** El libro real; con `inyectarFalla("libro")` falla en lugar de asentar (para probar que no queda nada a medias). */
  const libroConFalla = () => {
    const real = crearLibroDeProveedores();
    const cae = () => {
      if (falla === "libro") throw new Error("falla inyectada en el libro");
    };
    // `libro-pago` solo falla en el pago (el cargo de la factura se asienta): para probar que el pago no queda a medias.
    const caePago = () => {
      if (falla === "libro" || falla === "libro-pago") {
        throw new Error("falla inyectada en el libro");
      }
    };
    // `libro-nota` solo falla en las notas: para probar que la nota no queda a medias.
    const caeNota = () => {
      if (falla === "libro" || falla === "libro-nota") {
        throw new Error("falla inyectada en el libro");
      }
    };
    return {
      registrarNotaDeCredito: (...a: Parameters<typeof real.registrarNotaDeCredito>) => {
        caeNota();
        return real.registrarNotaDeCredito(...a);
      },
      anularNotaDeCredito: (...a: Parameters<typeof real.anularNotaDeCredito>) => {
        caeNota();
        return real.anularNotaDeCredito(...a);
      },
      registrarNotaDeDebito: (...a: Parameters<typeof real.registrarNotaDeDebito>) => {
        caeNota();
        return real.registrarNotaDeDebito(...a);
      },
      anularNotaDeDebito: (...a: Parameters<typeof real.anularNotaDeDebito>) => {
        caeNota();
        return real.anularNotaDeDebito(...a);
      },
      registrarCargo: (...a: Parameters<typeof real.registrarCargo>) => {
        cae();
        return real.registrarCargo(...a);
      },
      anularCargo: (...a: Parameters<typeof real.anularCargo>) => {
        cae();
        return real.anularCargo(...a);
      },
      registrarPago: (...a: Parameters<typeof real.registrarPago>) => {
        caePago();
        return real.registrarPago(...a);
      },
      anularPago: (...a: Parameters<typeof real.anularPago>) => {
        caePago();
        return real.anularPago(...a);
      },
      // El pago a cuenta (CP-2a): pasa sin falla inyectada; sus pruebas arman su propio libro con la falla que necesitan.
      cargosAbiertosDelProveedor: real.cargosAbiertosDelProveedor,
      registrarPagoACuenta: real.registrarPagoACuenta,
      anularPagoACuenta: real.anularPagoACuenta,
      pagosACuentaImputadosAlComprobante: real.pagosACuentaImputadosAlComprobante,
      hayPagoImputadoDesde: real.hayPagoImputadoDesde,
      comprobantesImputadosPorElPagoACuenta: real.comprobantesImputadosPorElPagoACuenta,
      centrosDeCostoDelPagoACuenta: real.centrosDeCostoDelPagoACuenta,
      aplicarAnticipo: real.aplicarAnticipo,
      deshacerAplicacion: real.deshacerAplicacion,
      anularRetencionDelPago: real.anularRetencionDelPago,
      creditosAbiertosDelProveedor: real.creditosAbiertosDelProveedor,
      aplicacionesAlComprobante: real.aplicacionesAlComprobante,
      excedenteDelPagoACuenta: real.excedenteDelPagoACuenta,
      // El ajuste manual del saldo (CP-5): pasa sin falla inyectada; sus pruebas arman su propio libro con la falla que necesitan.
      registrarAjusteDeSaldo: real.registrarAjusteDeSaldo,
      anularAjusteDeSaldo: real.anularAjusteDeSaldo,
    };
  };
  const entorno = crearEntornoDePrueba(propia.base, opciones.conexiones ?? 12, (tx) => {
    let primera = true;
    const repos = crearRepositoriosDeCompras(tx.db);
    return {
      ...tx,
      ...crearRepositoriosDeStock(tx.db),
      ...crearRepositoriosDeClientes(tx.db),
      ...armarAnonimizacionDePartesEnTx(tx.db, armarLecturasDeLaVentaSaldada(tx.db)),
      ...piezasDelLibro(tx.db),
      ...repos,
      // Fiscal (solo lectura para compras): el adaptador real de la condición de IVA de la empresa los usa sobre la misma conexión.
      emisores: crearRepositorioDeEmisores(tx.db.withTables<FiscalDb>()),
      datosFiscales: crearRepositorioDeDatosFiscales(tx.db.withTables<FiscalDb>()),
      // `ajuste` falla DESPUÉS de guardar el ajuste y su reparto (para probar que no queda ni la cabecera ni las filas).
      gastos: {
        ...repos.gastos,
        insertarAjuste: async (...argumentos: Parameters<typeof repos.gastos.insertarAjuste>) => {
          await repos.gastos.insertarAjuste(...argumentos);
          if (falla === "ajuste") throw new Error("falla inyectada en el ajuste");
        },
      },
      // `marca` falla DESPUÉS de guardar la marca (GS-MARCA): para probar que no queda ni la marca ni su derivada ni la auditoría.
      marcasDeSalida: {
        ...repos.marcasDeSalida,
        insertar: async (...argumentos: Parameters<typeof repos.marcasDeSalida.insertar>) => {
          const id = await repos.marcasDeSalida.insertar(...argumentos);
          if (falla === "marca") throw new Error("falla inyectada en la marca");
          return id;
        },
      },
      ofertasDeProveedor: {
        ...repos.ofertasDeProveedor,
        registrar: (...argumentos: Parameters<typeof repos.ofertasDeProveedor.registrar>) => {
          if (falla === "oferta") throw new Error("falla inyectada en la oferta");
          return repos.ofertasDeProveedor.registrar(...argumentos);
        },
        corregirPrecioDeCompra: async (
          ...argumentos: Parameters<typeof repos.ofertasDeProveedor.corregirPrecioDeCompra>
        ) => {
          if (falla === "oferta") throw new Error("falla inyectada en la oferta");
          return repos.ofertasDeProveedor.corregirPrecioDeCompra(...argumentos);
        },
      },
      recepciones: {
        ...repos.recepciones,
        insertarLineas: (...argumentos: Parameters<typeof repos.recepciones.insertarLineas>) => {
          if (falla === "lineas") throw new Error("falla inyectada en las líneas");
          return repos.recepciones.insertarLineas(...argumentos);
        },
      },
      derechos: {
        ...tx.derechos,
        deLaEmpresa: async (contexto) => {
          const reales = await tx.derechos.deLaEmpresa(contexto);
          if (perillasEncendidas.size === 0) return reales;
          return {
            ...reales,
            perillas: new Map(
              [...reales.perillas].map(([perilla, valor]) => [
                perilla,
                perillasEncendidas.has(perilla) && valor.tipo === "INTERRUPTOR"
                  ? { ...valor, encendida: true }
                  : valor,
              ]),
            ),
          };
        },
      },
      autorizacion: {
        ...tx.autorizacion,
        sucursalesDelActor: async (contexto, opcionesDeAlcance) => {
          const fijado = contexto.personaId === null ? undefined : alcances.get(contexto.personaId);
          return fijado ?? tx.autorizacion.sucursalesDelActor(contexto, opcionesDeAlcance);
        },
        delActor: async (contexto) => {
          const datos = await tx.autorizacion.delActor(contexto);
          if (primera) {
            primera = false;
            await barrera();
          }
          if (datos.rol === null) return datos;
          const sumados = ["catalogo", "stock", "compras", "caja"].filter(
            (m) => !sinModulos.has(m),
          );
          return {
            ...datos,
            modulosActivados: [...datos.modulosActivados, ...sumados],
            modulosHabilitados: [...datos.modulosHabilitados, ...sumados],
          };
        },
      },
    };
  }) as unknown as TransaccionesDePostgres<TxDePruebaConCompras>;
  const dueno = new pg.Client({ connectionString: propia.base.dueno });
  await dueno.connect();
  const reglas = opciones.reglas ?? REGLAS_DE_PRUEBA;
  /** El almacén de archivos en memoria (los adjuntos): nada sale de la máquina. */
  const almacen = crearAlmacenFalso();
  const dependencias = {
    transacciones: entorno,
    reglas,
    stock: crearPuertosDeStock({ reglas }),
    egresoDeCaja: crearEgresoDeCaja(reglas),
    ingresoDeCaja: crearIngresoDeCaja(reglas),
    salidasDeCaja: crearSalidasParaCompras(),
    libroDeProveedores: libroConFalla(),
    almacen,
    /** El secreto de la dirección de respuesta de un pedido de pago: 128 bits al azar en hexadecimal (la composición real hace lo mismo). */
    tokenDeRespuesta: () => randomBytes(16).toString("hex"),
    libroDeReintegros: crearLibroDeReintegros(),
    // La condición de la empresa frente al IVA: de entrada, responsable inscripto (el IVA de una Factura A es crédito fiscal); cada prueba la cambia con `fijarCondicionDeIva`.
    ivaDeLaEmpresa: {
      condicion: (tx: TxDeCompras, contexto: ContextoOperativo) =>
        condicionReal ? ivaReal.condicion(tx, contexto) : Promise.resolve(condicionDeIva),
      // Sin línea de tiempo fijada, la condición de siempre rige para cualquier fecha (lo que hacían las pruebas antes de COM-03b); con ella, rige la versión vigente a ese instante (la misma regla de fiscal).
      // Sin la condición real, la vigencia sale de la línea de tiempo falsa (la versión más antigua); sin línea, «sin emisor» (lo que cae al genérico, como antes de este mensaje).
      vigenciaDeLosDatos: (tx: TxDeCompras, contexto: ContextoOperativo) =>
        condicionReal
          ? ivaReal.vigenciaDeLosDatos(tx, contexto)
          : Promise.resolve(
              lineaDeCondiciones === null
                ? ({ tipo: "SIN_EMISOR" } as const)
                : lineaDeCondiciones.length === 0
                  ? ({ tipo: "SIN_VERSIONES" } as const)
                  : {
                      tipo: "DESDE" as const,
                      desde: new Date(
                        Math.min(...lineaDeCondiciones.map((v) => v.vigenteDesde.getTime())),
                      ),
                    },
            ),
      condicionEn: (tx: TxDeCompras, contexto: ContextoOperativo, instante: Date) =>
        condicionReal
          ? ivaReal.condicionEn(tx, contexto, instante)
          : Promise.resolve(
              lineaDeCondiciones === null
                ? condicionDeIva
                : (versionVigente(lineaDeCondiciones, instante)?.condicion ?? null),
            ),
    },
  };
  const casos = crearCasosDeUsoDeCompras(dependencias);
  const consultas = crearConsultasDeCompras(
    {
      transacciones: entorno,
      reglas,
      libroDeProveedores: dependencias.libroDeProveedores,
      almacen,
      salidasDeCaja: dependencias.salidasDeCaja,
      controlDeStock: crearControlDeStockParaComprar(reglas),
    },
    crearSalidasDelInformeDeGasto(),
  );
  const clientes = crearCasosDeUsoDeClientes({ transacciones: entorno, reglas });
  const catalogoCasos = crearCasosDeUsoDeCatalogo({
    transacciones: entorno,
    reglas,
    existencias: crearStockFalso(),
    generarCodigoDeCarta: codigoAlAzar,
  });
  const stockCasos = crearCasosDeUsoDeStock({ transacciones: entorno, reglas });
  const cajaCasos = crearCasosDeUsoDeCaja({
    transacciones: entorno,
    reglas,
  });

  const miembro = async (empresa: string, rol: RolDePrueba) => {
    const p = await crearPersonaDeBase(dueno);
    await crearMembresiaDeBase(dueno, empresa, p.id, rol);
    return p.id;
  };

  const escenario = async (): Promise<EscenarioDeCompras> => {
    const e = await crearEmpresaActiva(entorno);
    const sucursal = sucursalId(await sucursalDe(dueno, e.empresa));
    const { rows } = await dueno.query<{ id: string }>(
      "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
      [e.empresa],
    );
    const otraSucursal = sucursalId(rows[0]?.id as string);
    const gerente = personaId(await miembro(e.empresa, "GERENTE"));
    const administrador = personaId(await miembro(e.empresa, "ADMINISTRADOR"));
    const operador = personaId(await miembro(e.empresa, "OPERADOR"));
    await crearAsignacionDeBase(dueno, e.empresa, operador, sucursal);
    return {
      empresa: e.empresa,
      empresaId: e.empresa,
      sucursal,
      otraSucursal,
      gerente: comoEmpresa(e.empresa, gerente),
      administrador: comoEmpresa(e.empresa, administrador),
      operador: comoEmpresa(e.empresa, operador),
      personaDelGerente: gerente,
      personaDelOperador: operador,
    };
  };

  /** Otro operador de la empresa, asignado SOLO a la sucursal dada. */
  const operadorEn = async (
    e: Pick<EscenarioDeCompras, "empresa" | "empresaId">,
    sucursal: SucursalId,
  ): Promise<ContextoOperativo> => {
    const persona = personaId(await miembro(e.empresa, "OPERADOR"));
    await crearAsignacionDeBase(dueno, e.empresa, persona, sucursal);
    return comoEmpresa(e.empresaId, persona);
  };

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

  /**
   * Una caja de la sucursal con el medio efectivo y su sesión ABIERTA (con la jornada y el fondo, por el caso de uso de caja, como lo haría la pantalla):
   * el escenario del pago en efectivo. `cerrarSesion` la deja `CERRADA` por SQL del dueño (solo para probar «caja cerrada»).
   */
  const cajaAbierta = async (
    e: Pick<EscenarioDeCompras, "empresa" | "sucursal" | "gerente">,
    fondo = "1000.00",
  ) => {
    await dueno.query(
      "insert into medio_de_pago (empresa_id, tipo) values ($1, 'EFECTIVO') on conflict do nothing",
      [e.empresa],
    );
    const { rows } = await dueno.query<{ id: string }>(
      "insert into caja (empresa_id, sucursal_id, nombre) values ($1, $2, $3) returning id",
      [e.empresa, e.sucursal, `Caja ${sufijoUnico()}`],
    );
    const cajaId = rows[0]?.id as string;
    const r = await cajaCasos.abrirSesion(e.gerente, {
      claveDeIdempotencia: randomUUID(),
      sucursalId: e.sucursal,
      cajaId,
      fondoInicial: { moneda: "ARS", monto: fondo },
    });
    if (!r.ok) throw new Error(`no se pudo abrir la caja: ${JSON.stringify(r.error)}`);
    return { cajaId, sesionId: r.valor.sesionId };
  };

  /** Un proveedor (empresa con el rol `PROVEEDOR`) dado de alta con el caso de uso del directorio, como lo haría la pantalla. */
  const proveedor = async (
    quien: ContextoOperativo,
    datos: Readonly<Record<string, unknown>> = {},
  ): Promise<string> => {
    const r = await clientes.crearParte(quien, {
      idempotencia: randomUUID(),
      naturaleza: "JURIDICA",
      nombre: nombreDeLetrasUnico("Proveedor"),
      roles: ["PROVEEDOR"],
      ...datos,
    });
    if (!r.ok) throw new Error(`no se pudo crear el proveedor: ${JSON.stringify(r.error)}`);
    return r.valor.parteId;
  };

  /** Un producto de la empresa armado con SQL del dueño (el escenario, no lo que se prueba). */
  const producto = (
    empresa: string,
    datos: Readonly<{ clase?: ClaseDeUsoDePrueba; unidadBase?: string; dimension?: string }> = {},
  ) =>
    productoDeBase(dueno, empresa, {
      clase: datos.clase ?? "MATERIA_PRIMA",
      ...(datos.unidadBase === undefined ? {} : { unidadBase: datos.unidadBase }),
      ...(datos.dimension === undefined ? {} : { dimension: datos.dimension }),
    });
  const deposito = (
    e: Pick<EscenarioDeCompras, "empresa" | "sucursal">,
    datos: Parameters<typeof depositoDeBase>[2] = {},
  ) => depositoDeBase(dueno, e, datos);
  const articulo = (
    e: Pick<EscenarioDeCompras, "empresa">,
    datos: Parameters<typeof articuloDeBase>[2] = {},
  ) => articuloDeBase(dueno, e, datos);
  const existencia = (depositoId: string, articuloId: string) =>
    existenciaDe(dueno, depositoId, articuloId);

  return {
    propia,
    entorno,
    reglas,
    dueno,
    almacen,
    casos,
    consultas,
    clientes,
    catalogoCasos,
    stockCasos,
    cajaCasos,
    cajaAbierta,
    escenario,
    operadorEn,
    proveedor,
    producto,
    deposito,
    articulo,
    existencia,
    filas,
    contar,
    auditoria,
    alcances,
    /** Las dependencias reales de los casos de uso (para armar uno con otro parámetro, por ejemplo el tope de la exportación). */
    dependencias,
    inyectarFalla: (
      punto:
        "oferta" | "lineas" | "libro" | "libro-pago" | "libro-nota" | "ajuste" | "marca" | null,
    ) => {
      falla = punto;
    },
    armarBarrera: (participantes: number) => {
      barrera = crearBarrera(participantes);
    },
    /** La condición de la empresa frente al IVA que lee compras (`null`: no se puede leer). */
    fijarCondicionDeIva: (condicion: CondicionDeIvaDeLaEmpresa | null) => {
      condicionDeIva = condicion;
    },
    /** `true`: la condición sale de los datos fiscales confirmados de la base (hay que sembrarlos); `false`: vuelven la condición fija y la línea de tiempo falsa. */
    usarLaCondicionReal: (real: boolean) => {
      condicionReal = real;
    },
    /** La línea de tiempo de la condición de la empresa (versiones confirmadas); `null` la quita y vuelve la condición fija de `fijarCondicionDeIva`. */
    fijarLineaDeCondiciones: (
      versiones: ReadonlyArray<
        Readonly<{ numero: number; vigenteDesde: Date; condicion: CondicionDeIvaDeLaEmpresa }>
      > | null,
    ) => {
      lineaDeCondiciones = versiones;
    },
    soltarBarrera: () => {
      barrera = () => Promise.resolve();
    },
    /** Apaga un módulo para la autorización (queda «no activo»): el rol y la base siguen igual. */
    apagarModulo: (modulo: "stock" | "catalogo" | "compras" | "caja") => {
      sinModulos.add(modulo);
    },
    encenderModulo: (modulo: "stock" | "catalogo" | "compras" | "caja") => {
      sinModulos.delete(modulo);
    },
    /** Enciende una perilla de compras en los derechos de uso (el plan de las pruebas no las enciende). */
    encenderPerilla: (perilla: "recepcion_separada" | "conciliacion_de_tres_vias") => {
      perillasEncendidas.add(perilla);
    },
    apagarPerillas: () => {
      perillasEncendidas.clear();
    },
    cerrar: async () => {
      await dueno.end();
      await entorno.cerrar();
      await propia.destruir();
    },
  };
}

export type MontajeDeCompras = Awaited<ReturnType<typeof montarCompras>>;
