import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { crearDirectorioDePartes } from "../../clientes/publico";
import { decidirPorHuella, huellaDeComando } from "../dominio/huella";
import { esUuid } from "../dominio/identificadores";
import { textoDeImporte } from "../dominio/decimal";
import { esClasePagable, leerSalidaDeCaja, type LineaDePago } from "../dominio/pago";
import {
  claveDelEspejoDelPagoACuenta,
  huellaDelPagoACuenta,
  leerAnticipo,
  leerPagoACuenta,
  type ImputacionPedida,
} from "../dominio/pago-a-cuenta";
import { motivoDeAnulacionDesdeTexto } from "../dominio/registrar-compra";
import { autorizar, exigirAlcanceDeSucursal, exigirAlcanceDelComprobante, traducir } from "./comun";
import type { DependenciasDeCompras, TxDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";
import type { PagoACuentaGuardado } from "../persistencia/repositorio-de-pagos-a-cuenta";

type R<S> = Resultado<S, ErrorDeCompras>;

const directorio = crearDirectorioDePartes();

/** Lo que paga la línea en efectivo (la única que mueve la caja). */
const efectivo = (lineas: readonly LineaDePago[]): string =>
  lineas.find((l) => l.medio === "EFECTIVO")?.importe ?? "0.00";

export type SalidaDeUnPagoACuenta = Readonly<{
  pagoId: string;
  yaExistia: boolean;
  /** Lo que quedó como saldo a favor del proveedor (texto decimal en pesos); `null` si el pago ya existía (no se vuelve a calcular). */
  excedente: string | null;
}>;

/**
 * El alcance que hace falta para operar un pago a cuenta es el de sus CENTROS DE COSTO (lo que dejó asentado en el libro): una sucursal por cada centro y, si alguno es «sin sucursal», todas. Un pago sin facturas
 * imputadas, un anticipo sin sucursales y un saldo a favor sin centro quedan, entonces, solo para quien tiene alcance sobre TODAS (D3). Falla cerrado.
 */
async function exigirAlcanceDeLosCentros(
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  centros: readonly (string | null)[],
): Promise<Resultado<null, "SUCURSAL_FUERA_DE_ALCANCE">> {
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
  if (alcance === "TODAS") return ok(null);
  if (centros.length === 0 || centros.includes(null)) return err("SUCURSAL_FUERA_DE_ALCANCE");
  for (const centro of centros) {
    if (centro === null) continue;
    const dentro = await exigirAlcanceDeSucursal(tx, contexto, sucursalId(centro));
    if (!dentro.ok) return dentro;
  }
  return ok(null);
}

type Comun = Readonly<{
  clave: string;
  proveedorId: string;
  moneda?: string;
}>;

/** Lo que tienen en común el pago a cuenta y el anticipo, ya leído y validado fuera de la transacción. */
type Leido = Readonly<{
  fechaDePago: string;
  medios: readonly LineaDePago[];
  transferido: bigint;
  retenciones: Parameters<typeof huellaDelPagoACuenta>[1]["retenciones"];
  salida: Readonly<{ cajaId: string; motivo: string }> | null;
}>;

/**
 * Lo que hacen igual el pago a cuenta y el anticipo DENTRO de la transacción, ya autorizado: el proveedor, la repetición por clave, la cabecera con sus medios y retenciones, la salida de caja por lo efectivo, el asiento en
 * el libro y la auditoría. Los comprobantes que hubiera que imputar ya vienen bloqueados (por id ascendente) por quien llama: el pago se inserta DESPUÉS y el libro toma la parte del proveedor al final (orden de bloqueo único,
 * ver `cargo-de-la-factura.ts`).
 */
async function escribirElPago(
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeCompras,
  datos: Readonly<{
    clave: string;
    huella: string;
    tipo: "PAGO" | "ANTICIPO";
    proveedorId: string;
    leido: Leido;
    imputaciones: readonly ImputacionPedida[] | null;
    comprobantesBloqueados: readonly string[];
    sucursalIds: readonly string[];
    accion: "PAGO_A_CUENTA_DECLARADO" | "ANTICIPO_REGISTRADO";
  }>,
): Promise<R<SalidaDeUnPagoACuenta>> {
  const { empresaId } = contexto;
  const persona = contexto.personaId;
  if (persona === null) return err("SIN_PERMISO");
  const { leido } = datos;
  const pagoId = await tx.pagosACuentaDeProveedor.insertar(empresaId, {
    proveedorId: datos.proveedorId,
    tipo: datos.tipo,
    fechaDePago: leido.fechaDePago,
    importe: textoDeImporte(leido.transferido),
    medios: leido.medios,
    cajaId: leido.salida?.cajaId ?? null,
    motivoDeCaja: leido.salida?.motivo ?? null,
    clave: datos.clave,
    huella: datos.huella,
    retenciones: leido.retenciones,
    registradoPor: persona,
  });
  if (pagoId === undefined) {
    // Chocó con la clave: otro pedido igual ganó la carrera. Se decide como la repetición (misma huella: lo hecho; otra: clave reutilizada).
    const ganador = await tx.pagosACuentaDeProveedor.porClave(empresaId, datos.clave);
    if (ganador === null)
      throw new Error("el pago chocó con una restricción única que no es la clave");
    return decidirPorHuella(ganador.huella, datos.huella) === "REPETIDA"
      ? ok({ pagoId: ganador.id, yaExistia: true, excedente: null })
      : err("CLAVE_REUTILIZADA");
  }
  if (leido.salida !== null) {
    // La plata de la línea en efectivo (no la del total ni las retenciones) sale de una caja abierta de una sucursal dentro del alcance de quien paga (el puerto de caja lo comprueba con la sucursal de la propia caja).
    const egreso = await dependencias.egresoDeCaja.registrar(tx, contexto, {
      cajaId: leido.salida.cajaId,
      sucursalId: null,
      pagoId,
      importe: efectivo(leido.medios),
      motivo: leido.salida.motivo,
    });
    if (!egreso.ok) return err(egreso.error);
  }
  const enElLibro = await dependencias.libroDeProveedores.registrarPagoACuenta(tx, contexto, {
    pagoId,
    proveedorId: datos.proveedorId,
    tipo: datos.tipo,
    transferido: textoDeImporte(leido.transferido),
    retenciones: leido.retenciones.map((r) => r.importe),
    imputaciones: datos.imputaciones,
    comprobantesBloqueados: datos.comprobantesBloqueados,
    sucursalIds: datos.sucursalIds,
    hechoEn: contexto.ahora,
  });
  if (!enElLibro.ok) return err(enElLibro.error);
  // El alcance sobre lo que quedó asentado (sus centros de costo): un pago que no imputó a ninguna factura, o un saldo sin sucursal, es de quien alcanza TODAS.
  const centros = await dependencias.libroDeProveedores.centrosDeCostoDelPagoACuenta(tx, contexto, {
    pagoId,
    retenciones: leido.retenciones.map((_, i) => i + 1),
  });
  if (!centros.ok) return err(centros.error);
  const alcance = await exigirAlcanceDeLosCentros(tx, contexto, centros.valor);
  if (!alcance.ok) return alcance;
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: persona,
    accion: datos.accion,
    entidad: "pago_a_proveedor",
    entidadId: pagoId,
    despues: {
      proveedorId: datos.proveedorId,
      tipo: datos.tipo,
      fechaDePago: leido.fechaDePago,
      transferido: textoDeImporte(leido.transferido),
      medios: leido.medios,
      retenciones: leido.retenciones.map((r) => ({ tipo: r.tipo, importe: r.importe })),
      imputado: enElLibro.valor.imputado,
      excedente: enElLibro.valor.excedente,
      salidaDeCajaId: leido.salida?.cajaId ?? null,
    },
  });
  return ok({ pagoId, yaExistia: false, excedente: enElLibro.valor.excedente });
}

/** La repetición por clave antes de escribir: misma clave y mismo pedido devuelve lo hecho sin escribir ni auditar; misma clave y otro pedido, `CLAVE_REUTILIZADA`. */
async function repeticion(
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  clave: string,
  huella: string,
): Promise<R<SalidaDeUnPagoACuenta> | null> {
  const previa = await tx.pagosACuentaDeProveedor.porClave(contexto.empresaId, clave);
  if (previa === null) return null;
  return decidirPorHuella(previa.huella, huella) === "REPETIDA"
    ? ok({ pagoId: previa.id, yaExistia: true, excedente: null })
    : err("CLAVE_REUTILIZADA");
}

export type EntradaDeDeclararPagoACuenta = Comun &
  Readonly<{
    /** Fecha civil `YYYY-MM-DD`, no futura (el «hoy» de Argentina). */
    fechaDePago: string;
    /** Los medios con que se transfirió, cada uno con su importe (texto decimal): la suma es lo transferido. Un medio de cada tipo. */
    medios: readonly Readonly<{ medio: string; importe: string }>[];
    /** Las facturas (o gastos) a las que imputar y cuánto a cada una; vacía = todo a saldo a favor. O este, o `loMasAntiguo`. */
    imputaciones?: readonly Readonly<{ comprobanteId: string; importe: string }>[];
    /** Imputar a lo más antiguo (vencimiento, antigüedad, id): lo calcula el servidor, nunca el navegador. */
    loMasAntiguo?: boolean;
    /** Las retenciones practicadas (a mano): cancelan deuda igual que lo transferido y no mueven caja. */
    retenciones?: readonly Readonly<Record<string, unknown>>[];
    /** Obligatoria si hay una línea en efectivo (la plata de esa línea sale de esta caja abierta); sin efectivo no se admite. */
    salidaDeCaja?: Readonly<{ cajaId: string; motivo: string }>;
  }>;

/**
 * Pagar una o varias facturas (o gastos) de un proveedor en partes con UN pago (Compras CP-2a; decisiones del dueño del 04/12/2026). Cancela lo transferido (la suma de los medios) más las retenciones que se le practicaron: cada
 * factura se imputa hasta lo pendiente que el libro tiene BAJO BLOQUEO (no un `if`: el tope lo impone la base) y lo que sobra queda como saldo a favor sin pedir confirmación (D1; el aviso es de pantalla). Solo la línea en
 * efectivo mueve caja. Guard `comprobantes_de_proveedor.pagar` y alcance sobre CADA factura imputada (`exigirAlcanceDelComprobante`, como GS-3) y sobre lo asentado. ORDEN DE BLOQUEO: los comprobantes por id ASCENDENTE
 * (así dos pagos que cruzan las mismas facturas se turnan, sin abrazo mortal), el pago y la parte del libro. Repetición (`CLAVE_DE_IDEMPOTENCIA`): misma clave y mismo pedido devuelve el pago con `yaExistia` sin escribir ni
 * auditar; misma clave y otro pedido, `CLAVE_REUTILIZADA`. Una factura que ya pagó `declararPago` (pago vigente) no recibe imputaciones. Todo o nada: un fallo del libro, de la caja o del alcance deshace el pago entero.
 */
export function armarDeclararPagoACuenta(dependencias: DependenciasDeCompras) {
  return async function declararPagoACuenta(
    contexto: ContextoOperativo,
    entrada: EntradaDeDeclararPagoACuenta,
  ): Promise<R<SalidaDeUnPagoACuenta>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    if (!esUuid(entrada.clave) || !esUuid(entrada.proveedorId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    if (entrada.moneda !== undefined && entrada.moneda !== "ARS") return err("MONEDA_NO_SOPORTADA");
    const pedido = leerPagoACuenta(entrada, contexto.ahora);
    if (!pedido.ok) return pedido;
    const hayEfectivo = pedido.valor.medios.some((m) => m.medio === "EFECTIVO");
    const salida = leerSalidaDeCaja(entrada.salidaDeCaja, hayEfectivo ? "EFECTIVO" : "OTRO");
    if (!salida.ok) return salida;
    // El efectivo siempre sale de una caja abierta: un pago con una línea en efectivo sin caja no se declara (como `declararPago`).
    if (hayEfectivo && salida.valor === null) return err("SALIDA_DE_CAJA_INVALIDA");
    const imputaciones = pedido.valor.imputaciones;
    const huella = huellaDelPagoACuenta("declarar_pago_a_cuenta", pedido.valor, {
      proveedorId: entrada.proveedorId,
      modo: imputaciones === null ? "LO_MAS_ANTIGUO" : "IMPUTACIONES",
      salida: salida.valor,
      imputaciones: imputaciones ?? [],
      sucursalIds: [],
    });
    const leido: Leido = {
      fechaDePago: pedido.valor.fechaDePago,
      medios: pedido.valor.medios,
      transferido: pedido.valor.transferido,
      retenciones: pedido.valor.retenciones,
      salida: salida.valor,
    };
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeUnPagoACuenta>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, [
            "comprobantes_de_proveedor.pagar",
          ]);
          if (!permiso.ok) return permiso;
          const proveedor = await directorio.parteParaOperacion(
            tx,
            empresaId,
            entrada.proveedorId,
            "PROVEEDOR",
          );
          if (!proveedor.ok) return err("PROVEEDOR_NO_ENCONTRADO");
          const repetido = await repeticion(tx, contexto, entrada.clave, huella);
          if (repetido !== null) return repetido;
          // Qué comprobantes bloquear: los pedidos o, con «lo más antiguo», los que tienen algo abierto en el libro (lectura sin bloqueo; lo pendiente que cuenta se vuelve a leer bajo bloqueo).
          let candidatos: readonly string[];
          if (imputaciones !== null) {
            candidatos = imputaciones.map((i) => i.comprobanteId);
          } else {
            const abiertos = await dependencias.libroDeProveedores.cargosAbiertosDelProveedor(
              tx,
              contexto,
              { proveedorId: proveedor.valor.id },
            );
            if (!abiertos.ok) return err(abiertos.error);
            candidatos = abiertos.valor.map((c) => c.comprobanteId);
          }
          const ids = [...new Set(candidatos)].sort();
          for (const id of ids) {
            const comprobante = await tx.comprobantesDeProveedor.bloquear(empresaId, id);
            if (comprobante === null || comprobante.proveedorId !== proveedor.valor.id) {
              return err("COMPROBANTE_NO_ENCONTRADO");
            }
            const alcance = await exigirAlcanceDelComprobante(tx, contexto, comprobante.id);
            if (!alcance.ok) return alcance;
            if (comprobante.estado === "ANULADO") return err("COMPROBANTE_ANULADO");
            if (!esClasePagable(comprobante.clase)) return err("COMPROBANTE_NO_PAGABLE");
            const vigente = await tx.pagosDeProveedor.vigenteDe(empresaId, comprobante.id);
            if (vigente !== null)
              return err({ error: "COMPROBANTE_YA_PAGADO", pagoId: vigente.id });
          }
          return escribirElPago(tx, contexto, dependencias, {
            clave: entrada.clave,
            huella,
            tipo: "PAGO",
            proveedorId: proveedor.valor.id,
            leido,
            imputaciones,
            comprobantesBloqueados: ids,
            sucursalIds: [],
            accion: "PAGO_A_CUENTA_DECLARADO",
          });
        },
      ),
    );
  };
}

export type EntradaDeRegistrarAnticipo = Comun &
  Readonly<{
    fechaDePago: string;
    medios: readonly Readonly<{ medio: string; importe: string }>[];
    retenciones?: readonly Readonly<Record<string, unknown>>[];
    salidaDeCaja?: Readonly<{ cajaId: string; motivo: string }>;
    /** Las sucursales del anticipo (una o varias); sin ninguna es «sin sucursal» y solo opera quien tiene alcance sobre TODAS (D3). */
    sucursalIds?: readonly string[];
  }>;

/**
 * Pagar POR ADELANTADO a un proveedor, sin factura (Compras CP-2a, D3): el anticipo es un saldo a favor del proveedor (asiento `CREDITO_A_FAVOR` por lo transferido y uno `RETENCION_PRACTICADA` por cada retención, todos
 * sin imputar) que una persona aplica cuando llega la factura. Las sucursales son opcionales: una o varias (el saldo se reparte por partes iguales) o ninguna («sin sucursal»); sin sucursales solo opera quien tiene alcance
 * sobre TODAS. Solo la línea en efectivo mueve caja. Guard `comprobantes_de_proveedor.pagar`. Repetición (`CLAVE_DE_IDEMPOTENCIA`): el doble clic deja UN solo anticipo. Moneda distinta de pesos, `MONEDA_NO_SOPORTADA`.
 */
export function armarRegistrarAnticipoAProveedor(dependencias: DependenciasDeCompras) {
  return async function registrarAnticipoAProveedor(
    contexto: ContextoOperativo,
    entrada: EntradaDeRegistrarAnticipo,
  ): Promise<R<SalidaDeUnPagoACuenta>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    if (!esUuid(entrada.clave) || !esUuid(entrada.proveedorId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    if (entrada.moneda !== undefined && entrada.moneda !== "ARS") return err("MONEDA_NO_SOPORTADA");
    const pedido = leerAnticipo(entrada, contexto.ahora);
    if (!pedido.ok) return pedido;
    const hayEfectivo = pedido.valor.medios.some((m) => m.medio === "EFECTIVO");
    const salida = leerSalidaDeCaja(entrada.salidaDeCaja, hayEfectivo ? "EFECTIVO" : "OTRO");
    if (!salida.ok) return salida;
    if (hayEfectivo && salida.valor === null) return err("SALIDA_DE_CAJA_INVALIDA");
    const huella = huellaDelPagoACuenta("registrar_anticipo", pedido.valor, {
      proveedorId: entrada.proveedorId,
      modo: "ANTICIPO",
      salida: salida.valor,
      imputaciones: [],
      sucursalIds: pedido.valor.sucursalIds,
    });
    const leido: Leido = {
      fechaDePago: pedido.valor.fechaDePago,
      medios: pedido.valor.medios,
      transferido: pedido.valor.transferido,
      retenciones: pedido.valor.retenciones,
      salida: salida.valor,
    };
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeUnPagoACuenta>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, [
            "comprobantes_de_proveedor.pagar",
          ]);
          if (!permiso.ok) return permiso;
          const proveedor = await directorio.parteParaOperacion(
            tx,
            empresaId,
            entrada.proveedorId,
            "PROVEEDOR",
          );
          if (!proveedor.ok) return err("PROVEEDOR_NO_ENCONTRADO");
          const repetido = await repeticion(tx, contexto, entrada.clave, huella);
          if (repetido !== null) return repetido;
          // Las sucursales son de la empresa, están activas y dentro del alcance; sin ninguna, el anticipo es «sin sucursal» y exige TODAS.
          const alcance = await exigirAlcanceDeLosCentros(
            tx,
            contexto,
            pedido.valor.sucursalIds.length === 0 ? [null] : pedido.valor.sucursalIds,
          );
          if (!alcance.ok) return alcance;
          for (const id of pedido.valor.sucursalIds) {
            const sucursal = await tx.sucursales.obtener(empresaId, sucursalId(id));
            if (sucursal === null) return err("SUCURSAL_NO_ENCONTRADA");
            if (!sucursal.activa) return err("SUCURSAL_INACTIVA");
          }
          return escribirElPago(tx, contexto, dependencias, {
            clave: entrada.clave,
            huella,
            tipo: "ANTICIPO",
            proveedorId: proveedor.valor.id,
            leido,
            imputaciones: null,
            comprobantesBloqueados: [],
            sucursalIds: pedido.valor.sucursalIds,
            accion: "ANTICIPO_REGISTRADO",
          });
        },
      ),
    );
  };
}

export type EntradaDeAnularPagoACuenta = Readonly<{ pagoId: string; motivo: string }>;
export type SalidaDeAnularPagoACuenta = Readonly<{ anulado: true }>;

/**
 * Anular un pago a cuenta o un anticipo (Compras CP-2a): queda el espejo del pago y el de TODAS sus retenciones (nada se borra), con quién, cuándo y por qué; las imputaciones que hizo al pagar se deshacen y la deuda de las
 * facturas vuelve. Anular el pago no puede dejar sin efecto el certificado de una retención ante ARCA: eso es manual. Guard `comprobantes_de_proveedor.anular_pago`. Si el pago sacó efectivo de una caja, la anulación lo devuelve
 * en la misma transacción (con la caja cerrada, `EGRESO_DE_CAJA_NO_ANULABLE` y NO se anula nada). Un saldo a favor del pago ya aplicado a otra factura frena con `ANTICIPO_APLICADO`: primero se deshace esa aplicación.
 * Repetición (`RECHAZA_LA_REPETICION`): anular dos veces es `PAGO_YA_ANULADO` y no escribe; dos anulaciones a la vez dejan UNA (la única del espejo en la base). ORDEN DE BLOQUEO: los comprobantes que imputó, por id ascendente,
 * y después la parte del libro.
 */
export function armarAnularPagoACuenta(dependencias: DependenciasDeCompras) {
  return async function anularPagoACuenta(
    contexto: ContextoOperativo,
    entrada: EntradaDeAnularPagoACuenta,
  ): Promise<R<SalidaDeAnularPagoACuenta>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    const motivo = motivoDeAnulacionDesdeTexto(entrada.motivo);
    if (!motivo.ok) return motivo;
    if (!esUuid(entrada.pagoId)) return err("PAGO_NO_ENCONTRADO");
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeAnularPagoACuenta>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, [
            "comprobantes_de_proveedor.anular_pago",
          ]);
          if (!permiso.ok) return permiso;
          const pago: PagoACuentaGuardado | null = await tx.pagosACuentaDeProveedor.obtener(
            empresaId,
            entrada.pagoId,
          );
          // Una fila espejo no es un pago que se pueda anular.
          if (pago === null || pago.anulaA !== null) return err("PAGO_NO_ENCONTRADO");
          if ((await tx.pagosACuentaDeProveedor.espejoDe(empresaId, pago.id)) !== null) {
            return err("PAGO_YA_ANULADO");
          }
          const retenciones = (
            await tx.pagosACuentaDeProveedor.retencionesDe(empresaId, pago.id)
          ).map((r) => r.numero);
          const imputados =
            await dependencias.libroDeProveedores.comprobantesImputadosPorElPagoACuenta(
              tx,
              contexto,
              { pagoId: pago.id, retenciones },
            );
          if (!imputados.ok) return err(imputados.error);
          // Los comprobantes que imputó, por id ascendente: la factura se bloquea antes que el libro (orden único).
          for (const id of imputados.valor) {
            const comprobante = await tx.comprobantesDeProveedor.bloquear(empresaId, id);
            if (comprobante === null) return err("COMPROBANTE_NO_ENCONTRADO");
            const alcance = await exigirAlcanceDelComprobante(tx, contexto, comprobante.id);
            if (!alcance.ok) return alcance;
          }
          const centros = await dependencias.libroDeProveedores.centrosDeCostoDelPagoACuenta(
            tx,
            contexto,
            { pagoId: pago.id, retenciones },
          );
          if (!centros.ok) return err(centros.error);
          const alcance = await exigirAlcanceDeLosCentros(tx, contexto, centros.valor);
          if (!alcance.ok) return alcance;
          const enElLibro = await dependencias.libroDeProveedores.anularPagoACuenta(tx, contexto, {
            pagoId: pago.id,
            retenciones,
          });
          if (!enElLibro.ok) return err(enElLibro.error);
          if (pago.cajaId !== null) {
            const devuelto = await dependencias.egresoDeCaja.anular(tx, contexto, {
              pagoId: pago.id,
              motivo: motivo.valor,
            });
            if (!devuelto.ok) return err(devuelto.error);
          }
          const claveDelEspejo = claveDelEspejoDelPagoACuenta(pago.id, 0);
          await tx.pagosACuentaDeProveedor.anular(empresaId, pago, {
            por: persona,
            motivo: motivo.valor,
            clave: claveDelEspejo,
            huella: huellaDeComando("anular_pago_a_cuenta", [pago.id, motivo.valor], []),
          });
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: persona,
            accion: "PAGO_A_CUENTA_ANULADO",
            entidad: "pago_a_proveedor",
            entidadId: pago.id,
            antes: { estado: "VIGENTE", tipo: pago.tipo, importe: pago.importe },
            despues: { estado: "ANULADO", motivo: motivo.valor, retenciones: retenciones.length },
          });
          return ok({ anulado: true });
        },
      ),
    );
  };
}
