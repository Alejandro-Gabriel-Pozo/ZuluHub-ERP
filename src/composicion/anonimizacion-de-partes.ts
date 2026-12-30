import type { ConfiguracionDeTransacciones } from "../adaptadores/postgres/transacciones";
import type {
  AnonimizacionDePartesEnTx,
  CopiasDePartes,
  ImpedimentoDeAnonimizacion,
  ImpedimentosDeAnonimizacion,
} from "../modulos/clientes/publico";
import {
  crearRepositorioDeSesiones,
  type CajaDb,
  type RepositorioDeSesiones,
} from "../modulos/caja/publico";
import { crearRepositoriosDeCompras, type RepositoriosDeCompras } from "../modulos/compras/publico";
import { crearPasoDeAnonimizacionDeReservas } from "../modulos/reservas/publico";
import {
  crearRepositorioDeCuentasDeClientes,
  type CuentaDelClienteDb,
  type RepositorioDeCuentasDeClientes,
} from "../modulos/cuenta_corriente/publico";
import {
  SENTIDOS,
  crearRepositorioDeSaldos,
  type RepositorioDeSaldos,
  type SaldosDb,
} from "../modulos/saldos_de_partes/publico";
import {
  crearRepositoriosDeVentas,
  estaSaldado,
  saldadaSoloConNotaDeCredito,
  type RepositoriosDeVentas,
  type SaldadoDeVentas,
} from "../modulos/ventas/publico";
import { importeCero, importesIguales } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import type { EmpresaId } from "../primitivas/identificadores/marca";
import { ok, type Resultado } from "../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../puertos/transacciones";

/**
 * Anonimizar una parte (`clientes`) sin que `clientes` conozca a los módulos de arriba (ADR-001): la composición arma, sobre la MISMA conexión de la transacción,
 * lo que impide anonimizar y las copias que se vacían. Previene: anonimizar a una persona que todavía debe o tiene a favor (el saldo quedaría sin nombre) y dejar
 * una copia de sus datos viva en otro módulo. Chequeo: `test/integracion/clientes-anonimizar.test.ts` y `anonimizacion-de-partes.test.ts`.
 */

const OPERACIONES_PENDIENTES = "OPERACIONES_PENDIENTES" as const;

/**
 * Una fuente de impedimentos: un módulo que sabe algo de la parte y puede impedir que se anonimice. Devuelve los suyos (vacío: no impide) y NO captura errores: si no
 * puede leer, la excepción corta la transacción y no se anonimiza (falla cerrado). Los módulos que se conecten después (la ficha de cuenta corriente del cliente, CC-1;
 * las cuentas a cobrar de clientes) suman la suya a la lista de `armarAnonimizacionDePartesEnTx`.
 */
export type FuenteDeImpedimentos = (
  empresa: Parameters<ImpedimentosDeAnonimizacion["impedimentos"]>[0],
  parteId: string,
) => Promise<readonly ImpedimentoDeAnonimizacion[]>;

/** Lo que impide anonimizar a una parte: los impedimentos de TODAS las fuentes, en orden, sin cortar en la primera (el caso de uso los devuelve todos). */
export function crearImpedimentosDeAnonimizacion(
  fuentes: readonly FuenteDeImpedimentos[],
): ImpedimentosDeAnonimizacion {
  return {
    async impedimentos(empresa, parteId) {
      const todos: ImpedimentoDeAnonimizacion[] = [];
      for (const fuente of fuentes) todos.push(...(await fuente(empresa, parteId)));
      return todos;
    },
  };
}

/**
 * La fuente del libro de saldos: la parte tiene saldo distinto de cero, a favor o en contra (decisión del dueño, 25/11/2026), en cualquiera de los dos sentidos (lo que debe
 * y lo que se le debe), en el total o en CUALQUIER centro de costo (un +10 en una sucursal y un −10 en otra suman cero pero siguen siendo saldo). Lee `saldo_de_parte` y
 * su desglose, que mantiene la base. LIMITACIÓN: solo ve lo que ya está asentado en el libro (proveedores, desde que Compras lo conecte); lo que no está en el libro (por
 * ejemplo las cuentas a cobrar de clientes) no lo ve.
 * Además, con saldo cero, impide si al proveedor le queda una factura, un pago o una nota sin saldar (dueño, 26/12/2026, 3e: «si hay facturas o pagos pendientes, no se anonimiza»): una factura impaga y un
 * anticipo sin aplicar del mismo monto se compensan en el saldo. Dos ajustes de saldo que se compensan no cuentan.
 */
export function fuenteDeSaldoDelLibro(
  saldos: Pick<
    RepositorioDeSaldos,
    "saldoDeParte" | "saldoPorCentroDeCosto" | "hayFacturasOPagosSinSaldar"
  >,
): FuenteDeImpedimentos {
  const cero = importeCero(ARS);
  return async (empresa, parteId) => {
    for (const sentido of SENTIDOS) {
      const total = await saldos.saldoDeParte(empresa, parteId, sentido);
      const centros = await saldos.saldoPorCentroDeCosto(empresa, parteId, sentido);
      if (!importesIguales(total, cero) || centros.some((c) => !importesIguales(c.importe, cero))) {
        return [{ modulo: "saldos_de_partes", motivo: "SALDO_DISTINTO_DE_CERO" }];
      }
    }
    // Solo del lado de proveedores: del lado del cliente, la ficha de cuenta corriente ya impide y la seña retenida cuenta en el desglose.
    return (await saldos.hayFacturasOPagosSinSaldar(empresa, parteId, "A_PAGAR"))
      ? [{ modulo: "saldos_de_partes", motivo: OPERACIONES_PENDIENTES }]
      : [];
  };
}

/**
 * La fuente de la cuenta corriente de clientes (CC-1): el cliente tiene ficha, HABILITADA o SUSPENDIDA (decisión del orquestador, 26/11/2026: cualquier ficha impide, por simple y
 * reversible; la ficha no se suspende ni se toca desde acá). La ficha no se borra, así que una vez que existe, impide hasta que se decida otra cosa.
 */
export function fuenteDeCuentaDelCliente(
  cuentas: Pick<RepositorioDeCuentasDeClientes, "obtenerPorParte">,
): FuenteDeImpedimentos {
  return async (empresa, parteId) =>
    (await cuentas.obtenerPorParte(empresa, parteId)) === null
      ? []
      : [{ modulo: "cuenta_corriente", motivo: "CUENTA_CORRIENTE_DEL_CLIENTE" }];
}

/**
 * LAS FUENTES DE IMPEDIMENTO QUE EL DUEÑO EXIGIÓ (DEC-CLI-001, 06/12/2026): la lista de lo que tiene que estar registrado para que la pantalla ofrezca «Anonimizar». UNA sola lista: la pantalla, el
 * servidor y las pruebas la leen de acá. El botón NO sale mientras falte una (condición del dueño: nunca el botón primero). Previene: ofrecer anonimizar sin mirar lo que todavía no se resolvió.
 * Chequeo: `src/composicion/anonimizacion-de-partes.test.ts` (la lista registrada contiene todas las exigidas) y `test/integracion/clientes-anonimizar-pendientes.test.ts`.
 *  Fuentes propias: saldo del libro y cuenta corriente (las de siempre), 1 órdenes de compra PEDIDAS, 4 tickets abiertos, 5 caja abierta con el cliente, 7 diferencias de conciliación ABIERTA o
 *  ESPERANDO_DOCUMENTO y 9 órdenes de compra en BORRADOR. Las otras cuatro de la lista del dueño NO tienen fuente propia (una regla, un lugar; decisión de Padre, 06/12/2026): 2 anticipos o pagos a cuenta
 *  sin aplicar, 3 cuentas a cobrar de clientes, 6 facturas o gastos sin pagar y 8 reintegros en curso viven TODAS en el libro de saldos (compras no tiene otra tabla de plata) y las cubre «saldo distinto
 *  de cero»; una prueba por caso lo demuestra (`test/integracion/clientes-anonimizar-pendientes.test.ts`). Con saldo cero y algo vivo (factura impaga compensada por un anticipo) lo ve la misma fuente del libro.
 */
export const FUENTES_EXIGIDAS_PARA_ANONIMIZAR = [
  "SALDO_DEL_LIBRO",
  "CUENTA_CORRIENTE_DEL_CLIENTE",
  "ORDENES_DE_COMPRA_PEDIDAS",
  "TICKETS_ABIERTOS",
  "CAJA_ABIERTA_CON_EL_CLIENTE",
  "DIFERENCIAS_DE_CONCILIACION",
  "ORDENES_DE_COMPRA_EN_BORRADOR",
] as const;
export type IdDeFuenteDeImpedimentos = (typeof FUENTES_EXIGIDAS_PARA_ANONIMIZAR)[number];

/** La fuente de una pregunta de sí o no: si responde que sí, la parte tiene operaciones pendientes en ese módulo. No captura errores: si no puede leer, no se anonimiza (falla cerrado). */
function fuenteDePendientes(
  modulo: ImpedimentoDeAnonimizacion["modulo"],
  hay: (empresa: Parameters<FuenteDeImpedimentos>[0], parteId: string) => Promise<boolean>,
): FuenteDeImpedimentos {
  return async (empresa, parteId) =>
    (await hay(empresa, parteId)) ? [{ modulo, motivo: OPERACIONES_PENDIENTES }] : [];
}

/** (1) y (9): el proveedor tiene una orden de compra en ese estado. */
export function fuenteDeOrdenesDeCompra(
  ordenes: Pick<RepositoriosDeCompras["ordenesPorEstado"], "hayOrdenEnEstado">,
  estado: "PEDIDA" | "BORRADOR",
): FuenteDeImpedimentos {
  return fuenteDePendientes("compras", (empresa, parteId) =>
    ordenes.hayOrdenEnEstado(empresa, parteId, estado),
  );
}

/** (7): el proveedor tiene una diferencia de la conciliación `ABIERTA` o `ESPERANDO_DOCUMENTO` (la de la factura de origen). */
export function fuenteDeDiferenciasDeConciliacion(
  diferencias: Pick<RepositoriosDeCompras["diferenciasDelProveedor"], "hayDiferenciaSinCerrar">,
): FuenteDeImpedimentos {
  return fuenteDePendientes("compras", (empresa, parteId) =>
    diferencias.hayDiferenciaSinCerrar(empresa, parteId),
  );
}

/** Lo que la anonimización mira de una venta a cuenta: con qué se saldó y si su factura ya salió (lo arma `saldado-de-ventas.ts`). */
export type LecturasDeLaVentaSaldada = Readonly<{
  saldado: Pick<SaldadoDeVentas, "deLosTickets">;
  /** Los comprobantes de esa lista que ya salieron (autorizados) y siguen valiendo. */
  emitidos(empresa: EmpresaId, comprobanteIds: readonly string[]): Promise<ReadonlySet<string>>;
}>;

/**
 * (4): el cliente tiene un ticket EMITIDO (cerrado, sin cobrar en caja ni anular) a su nombre. SUPUESTO (DEC-CLI-006; pendiente de OK del dueño): una venta a cuenta saldada deja de trabar SOLO si ya no
 * le falta factura: se saldó solo con nota de crédito (no se factura) o su factura ya salió. Saldada con plata o por compensación y sin factura, traba: anonimizado, saldría sin sus datos.
 */
export function fuenteDeTicketsAbiertos(
  tickets: Pick<RepositoriosDeVentas["pendientesDelCliente"], "ticketsEmitidos">,
  documentos: Pick<RepositoriosDeVentas["documentos"], "vigentesDe">,
  venta: LecturasDeLaVentaSaldada,
): FuenteDeImpedimentos {
  return fuenteDePendientes("ventas", async (empresa, parteId) => {
    const emitidos = await tickets.ticketsEmitidos(empresa, parteId);
    if (emitidos.length === 0) return false;
    const saldados = await venta.saldado.deLosTickets(empresa, emitidos);
    const porFacturar = emitidos.filter((id) => {
      const s = saldados.get(id);
      return !estaSaldado(s) || !saldadaSoloConNotaDeCredito(s);
    });
    if (porFacturar.some((id) => !estaSaldado(saldados.get(id)))) return true;
    if (porFacturar.length === 0) return false;
    const punteros = await documentos.vigentesDe(empresa, porFacturar);
    const salieron = await venta.emitidos(
      empresa,
      punteros.map((d) => d.comprobanteId),
    );
    const facturados = new Set<string>(
      punteros.filter((d) => salieron.has(d.comprobanteId)).map((d) => d.ticketId),
    );
    return porFacturar.some((id) => !facturados.has(id));
  });
}

/**
 * (5) SUPUESTO (DEC-CLI-002; decisión de Padre, 06/12/2026; cuesta poco revertirlo): «caja abierta con el cliente» se DERIVA por el ticket, porque ni el cobro ni el movimiento ni la sesión de caja guardan a la
 * persona. Es una venta o un cobro de un ticket cargado a ese cliente cuya sesión de caja todavía no se cerró (ABIERTA o EN_CIERRE). No existe la seña (no hay reservas): no se arma. Ventas dice dónde
 * cayó lo del cliente y Caja dice si alguna de esas sesiones sigue sin cerrar: ninguno conoce al otro.
 */
export function fuenteDeCajaAbiertaConElCliente(
  tickets: Pick<RepositoriosDeVentas["pendientesDelCliente"], "cajaDeSusTickets">,
  sesiones: Pick<RepositorioDeSesiones, "hayNoCerradaEntre">,
): FuenteDeImpedimentos {
  return fuenteDePendientes("caja", async (empresa, parteId) => {
    const { sesiones: deLosTickets, cobros } = await tickets.cajaDeSusTickets(empresa, parteId);
    return sesiones.hayNoCerradaEntre(empresa, deLosTickets, cobros);
  });
}

/** La conexión de la transacción, de la que se arma cada módulo. */
type ConexionDeTransaccion = Parameters<ConfiguracionDeTransacciones<unknown>["armar"]>[0];

/** Los repositorios de lectura que usan las fuentes, armados sobre la MISMA conexión de la transacción. */
export type ModulosDeLasFuentes = Readonly<{
  saldos: RepositorioDeSaldos;
  cuentasDeClientes: RepositorioDeCuentasDeClientes;
  compras: RepositoriosDeCompras;
  ventas: RepositoriosDeVentas;
  ventaSaldada: LecturasDeLaVentaSaldada;
  sesiones: RepositorioDeSesiones;
}>;

/**
 * El REGISTRO de fuentes: cada una con su id de la lista exigida. Es la única lista de fuentes registradas (el servidor arma de acá lo que impide; la pantalla, de acá, si ofrece el botón).
 * Las nueve fuentes de la lista del dueño están registradas (la 7, diferencias de conciliación, desde que DIF-1a, migración 0146, entró a `main`).
 */
export const REGISTRO_DE_FUENTES: readonly Readonly<{
  id: IdDeFuenteDeImpedimentos;
  armar: (m: ModulosDeLasFuentes) => FuenteDeImpedimentos;
}>[] = [
  { id: "SALDO_DEL_LIBRO", armar: (m) => fuenteDeSaldoDelLibro(m.saldos) },
  {
    id: "CUENTA_CORRIENTE_DEL_CLIENTE",
    armar: (m) => fuenteDeCuentaDelCliente(m.cuentasDeClientes),
  },
  {
    id: "ORDENES_DE_COMPRA_PEDIDAS",
    armar: (m) => fuenteDeOrdenesDeCompra(m.compras.ordenesPorEstado, "PEDIDA"),
  },
  {
    id: "TICKETS_ABIERTOS",
    armar: (m) =>
      fuenteDeTicketsAbiertos(m.ventas.pendientesDelCliente, m.ventas.documentos, m.ventaSaldada),
  },
  {
    id: "CAJA_ABIERTA_CON_EL_CLIENTE",
    armar: (m) => fuenteDeCajaAbiertaConElCliente(m.ventas.pendientesDelCliente, m.sesiones),
  },
  {
    id: "DIFERENCIAS_DE_CONCILIACION",
    armar: (m) => fuenteDeDiferenciasDeConciliacion(m.compras.diferenciasDelProveedor),
  },
  {
    id: "ORDENES_DE_COMPRA_EN_BORRADOR",
    armar: (m) => fuenteDeOrdenesDeCompra(m.compras.ordenesPorEstado, "BORRADOR"),
  },
];

/** Los ids de las fuentes registradas. */
export const FUENTES_REGISTRADAS: readonly IdDeFuenteDeImpedimentos[] = REGISTRO_DE_FUENTES.map(
  (r) => r.id,
);

/** Las fuentes exigidas que todavía no están registradas (vacío: se puede ofrecer «Anonimizar»). */
export function fuentesExigidasQueFaltan(
  registradas: readonly IdDeFuenteDeImpedimentos[],
): readonly IdDeFuenteDeImpedimentos[] {
  return FUENTES_EXIGIDAS_PARA_ANONIMIZAR.filter((id) => !registradas.includes(id));
}

/**
 * Si la base rechaza las altas sobre una persona anonimizada en TODAS las tablas atadas a una parte (migración 0151, PR-2 de PR-CLI-ANONIMIZAR; DEC-CLI-001). Sin ella, una orden, un ticket o un
 * comprobante que entra a la vez que la anonimización puede dejar a la persona anonimizada con un pendiente. Es `true` desde que 0151 está aplicada en las bases (PR-3 de PR-CLI-ANONIMIZAR); volver a `false` apaga el botón.
 */
const LA_BASE_RECHAZA_ALTAS_SOBRE_ANONIMIZADAS = true;

/**
 * Si la pantalla puede ofrecer «Anonimizar»: solo con TODAS las fuentes exigidas registradas (condición del dueño: nunca el botón primero) Y con la base protegida contra las altas concurrentes
 * (`LA_BASE_RECHAZA_ALTAS_SOBRE_ANONIMIZADAS`).
 */
export function anonimizacionDisponible(
  registradas: readonly IdDeFuenteDeImpedimentos[],
  laBaseRechazaAltas: boolean,
): boolean {
  return fuentesExigidasQueFaltan(registradas).length === 0 && laBaseRechazaAltas;
}

export const ANONIMIZACION_DISPONIBLE: boolean = anonimizacionDisponible(
  FUENTES_REGISTRADAS,
  LA_BASE_RECHAZA_ALTAS_SOBRE_ANONIMIZADAS,
);

/** Un módulo que guarda una copia de datos personales de la parte y sabe vaciarla en la transacción de quien anonimiza. */
export type PasoDeCopiaDeParte = (
  empresa: Parameters<CopiasDePartes["anonimizarCopiasEnTx"]>[0],
  parteId: string,
  ahora: Date,
) => Promise<Resultado<null, ErrorDePersistencia>>;

/**
 * Las copias de la parte que se vacían en la misma transacción: los pasos de los módulos que las guardan, en orden; el primero que falla corta y la
 * transacción entera se revierte. Hoy hay uno: el de `reservas` (las estadías vinculadas a la parte; migración 0178). Compras y fiscal conservan la copia impresa de sus
 * comprobantes por obligación fiscal y ventas no guarda datos personales por su cuenta: no suman paso.
 */
export function crearCopiasDePartes(pasos: readonly PasoDeCopiaDeParte[] = []): CopiasDePartes {
  return {
    async anonimizarCopiasEnTx(empresa, parteId, ahora) {
      for (const paso of pasos) {
        const resultado = await paso(empresa, parteId, ahora);
        if (!resultado.ok) return resultado;
      }
      return ok(null);
    },
  };
}

/** Arma las fuentes de un registro sobre la conexión de la transacción. */
function fuentesDeLaTransaccion(
  db: ConexionDeTransaccion,
  ventaSaldada: LecturasDeLaVentaSaldada,
  registro: typeof REGISTRO_DE_FUENTES,
): readonly FuenteDeImpedimentos[] {
  const modulos: ModulosDeLasFuentes = {
    saldos: crearRepositorioDeSaldos(db.withTables<SaldosDb>()),
    cuentasDeClientes: crearRepositorioDeCuentasDeClientes(db.withTables<CuentaDelClienteDb>()),
    compras: crearRepositoriosDeCompras(db),
    ventas: crearRepositoriosDeVentas(db),
    ventaSaldada,
    sesiones: crearRepositorioDeSesiones(db.withTables<CajaDb>()),
  };
  return registro.map((r) => r.armar(modulos));
}

export function armarAnonimizacionDePartesEnTx(
  db: ConexionDeTransaccion,
  ventaSaldada: LecturasDeLaVentaSaldada,
): Readonly<{ anonimizacionDePartes: AnonimizacionDePartesEnTx }> {
  return {
    anonimizacionDePartes: {
      impedimentos: crearImpedimentosDeAnonimizacion(
        fuentesDeLaTransaccion(db, ventaSaldada, REGISTRO_DE_FUENTES),
      ),
      copias: crearCopiasDePartes([crearPasoDeAnonimizacionDeReservas(db)]),
    },
  };
}
