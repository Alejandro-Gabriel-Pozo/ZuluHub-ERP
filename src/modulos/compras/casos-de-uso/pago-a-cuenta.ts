import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { err, type Resultado } from "../../../primitivas/resultado/resultado";
import { crearDirectorioDePartes } from "../../clientes/publico";
import { esUuid } from "../dominio/identificadores";
import { esClasePagable, leerSalidaDeCaja } from "../dominio/pago";
import { huellaDeComando } from "../dominio/huella";
import { huellaDelPagoACuenta, leerAnticipo, leerPagoACuenta } from "../dominio/pago-a-cuenta";
import { autorizar, exigirAlcanceDelComprobante, traducir } from "./comun";
import type { DependenciasDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";
import {
  escribirElPago,
  exigirAlcanceDeLosCentros,
  repeticion,
  type Comun,
  type Leido,
  type SalidaDeUnPagoACuenta,
} from "./pago-a-cuenta-comun";
import { importeDeOtrosPagos, vistasValidas, type FacturaVista } from "./otro-pago-mientras-miraba";
import {
  leerRespuestasSobrePedidos,
  pedidosActivosBloqueados,
  type RespuestaSobreUnPedido,
} from "./pregunta-del-pedido-a-cuenta";

type R<S> = Resultado<S, ErrorDeCompras>;

const directorio = crearDirectorioDePartes();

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
    /** «Registrar igual» ante el aviso de la caja en negativo. */
    confirmaciones?: readonly string[] | undefined;
    /** Una respuesta por cada pedido activo cuyas facturas el pago imputa: «¿Este pago es el del pedido…?». */
    delPedido?: readonly RespuestaSobreUnPedido[] | undefined;
    /** Lo que la pantalla mostraba de cada factura, para avisar si otro la pagó mientras tanto. */
    vistas?: readonly FacturaVista[] | undefined;
    /** El importe del aviso de otro pago que la persona ya vio: registra igual solo si no entró nada más desde entonces. */
    avisado?: string | undefined;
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
    const vistas = entrada.vistas ?? [];
    if (!vistasValidas(vistas)) return err("IDENTIFICADOR_INVALIDO");
    const respuestas = leerRespuestasSobrePedidos(entrada.delPedido);
    if (!respuestas.ok) return respuestas;
    const huellaDelPago = huellaDelPagoACuenta("declarar_pago_a_cuenta", pedido.valor, {
      proveedorId: entrada.proveedorId,
      modo: imputaciones === null ? "LO_MAS_ANTIGUO" : "IMPUTACIONES",
      salida: salida.valor,
      imputaciones: imputaciones ?? [],
      sucursalIds: [],
    });
    // Sin respuestas, la huella de siempre.
    const huella =
      respuestas.valor.length === 0
        ? huellaDelPago
        : huellaDeComando(
            "declarar_pago_a_cuenta_con_pedido",
            [huellaDelPago],
            respuestas.valor.map((r) => [r.pedidoId, r.esElPago ? "SI" : "NO"]),
          );
    const leido: Leido = {
      fechaDePago: pedido.valor.fechaDePago,
      medios: pedido.valor.medios,
      transferido: pedido.valor.transferido,
      retenciones: pedido.valor.retenciones,
      salida: salida.valor,
      confirmaciones: entrada.confirmaciones,
    };
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeUnPagoACuenta>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, [
            "comprobantes_de_proveedor.pagar",
          ]);
          if (!permiso.ok) return permiso;
          // La repetición va ANTES de mirar el estado de hoy (proveedor dado de baja, comprobantes ya pagados): el mismo pedido devuelve lo hecho.
          const repetido = await repeticion(tx, contexto, dependencias, entrada.clave, huella);
          if (repetido !== null) return repetido;
          const proveedor = await directorio.parteParaOperacion(
            tx,
            empresaId,
            entrada.proveedorId,
            "PROVEEDOR",
            // A un proveedor desactivado se le paga lo que se le debe (DEC-COM-281); lo que quede a favor se rechaza más abajo.
            { admiteDeBaja: true },
          );
          if (!proveedor.ok) return err("PROVEEDOR_NO_ENCONTRADO");
          // Desactivado: solo sin saldo a favor (un adelanto nuevo necesita el aviso, que todavía no existe).
          const activo = await directorio.parteParaOperacion(
            tx,
            empresaId,
            entrada.proveedorId,
            "PROVEEDOR",
          );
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
          // Lo que la pantalla mostraba y este pago toca: con «la más antigua primero», todo lo que se veía.
          const aRevisar =
            imputaciones === null ? vistas : vistas.filter((v) => ids.includes(v.comprobanteId));
          // Todos los bloqueos en el mismo orden (por id), también los de las facturas que solo se revisan; de todas se exige alcance antes de decir nada de ellas.
          const bloqueados = [];
          for (const id of [...new Set([...ids, ...aRevisar.map((v) => v.comprobanteId)])].sort()) {
            const comprobante = await tx.comprobantesDeProveedor.bloquear(empresaId, id);
            if (comprobante === null || comprobante.proveedorId !== proveedor.valor.id) {
              return err("COMPROBANTE_NO_ENCONTRADO");
            }
            const alcance = await exigirAlcanceDelComprobante(tx, contexto, comprobante.id);
            if (!alcance.ok) return alcance;
            if (ids.includes(id)) bloqueados.push(comprobante);
          }
          const otros = await importeDeOtrosPagos(
            tx,
            contexto,
            dependencias.libroDeProveedores,
            proveedor.valor.id,
            aRevisar,
          );
          if (!otros.ok) return err(otros.error);
          if (otros.valor !== null && otros.valor !== entrada.avisado) {
            // El mismo envío dos veces a la vez: el que ganó ya es visible bajo el bloqueo y se devuelve, sin aviso.
            const gemelo = await repeticion(tx, contexto, dependencias, entrada.clave, huella);
            if (gemelo !== null) return gemelo;
            return err({ error: "OTRO_PAGO_REGISTRADO", importe: otros.valor });
          }
          // Aceptado el aviso, una factura que la pantalla mostraba con deuda y se pagó con «Declarar pago» no frena: no le queda nada para imputar y el importe va a favor.
          const aceptadas = new Set(
            otros.valor === null ? [] : aRevisar.map((v) => v.comprobanteId),
          );
          for (const comprobante of bloqueados) {
            if (comprobante.estado === "ANULADO") return err("COMPROBANTE_ANULADO");
            if (!esClasePagable(comprobante.clase)) return err("COMPROBANTE_NO_PAGABLE");
            if (aceptadas.has(comprobante.id)) continue;
            const vigente = await tx.pagosDeProveedor.vigenteDe(empresaId, comprobante.id);
            if (vigente !== null)
              return err({ error: "COMPROBANTE_YA_PAGADO", pagoId: vigente.id });
          }
          const pedidos = await pedidosActivosBloqueados(tx, empresaId, ids, respuestas.valor);
          if (!pedidos.ok) return pedidos;
          return escribirElPago(tx, contexto, dependencias, {
            pedidos: pedidos.valor,
            respuestas: respuestas.valor,
            clave: entrada.clave,
            huella,
            tipo: "PAGO",
            proveedorId: proveedor.valor.id,
            leido,
            imputaciones,
            comprobantesBloqueados: ids,
            sucursalIds: [],
            porcentajes: null,
            accion: "PAGO_A_CUENTA_DECLARADO",
            soloLoQueSeDebe: !activo.ok,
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
    /** «Registrar igual» ante el aviso de la caja en negativo. */
    confirmaciones?: readonly string[] | undefined;
    /** Las sucursales del anticipo (una o varias); sin ninguna es «sin sucursal» y solo opera quien tiene alcance sobre TODAS (D3). */
    sucursalIds?: readonly string[];
    /** El reparto a mano por sucursal, igual que el de un gasto (suma 100); sin él, partes iguales entre `sucursalIds`. */
    reparto?: readonly Readonly<{ sucursalId: string | null; porcentaje: string }>[];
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
      porcentajes: pedido.valor.porcentajes,
    });
    const leido: Leido = {
      fechaDePago: pedido.valor.fechaDePago,
      medios: pedido.valor.medios,
      transferido: pedido.valor.transferido,
      retenciones: pedido.valor.retenciones,
      salida: salida.valor,
      confirmaciones: entrada.confirmaciones,
    };
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeUnPagoACuenta>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, [
            "comprobantes_de_proveedor.pagar",
          ]);
          if (!permiso.ok) return permiso;
          // La repetición va ANTES de mirar el estado de hoy (proveedor dado de baja, comprobantes ya pagados): el mismo pedido devuelve lo hecho.
          const repetido = await repeticion(tx, contexto, dependencias, entrada.clave, huella);
          if (repetido !== null) return repetido;
          const proveedor = await directorio.parteParaOperacion(
            tx,
            empresaId,
            entrada.proveedorId,
            "PROVEEDOR",
          );
          if (!proveedor.ok) return err("PROVEEDOR_NO_ENCONTRADO");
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
            porcentajes: pedido.valor.porcentajes,
            accion: "ANTICIPO_REGISTRADO",
          });
        },
      ),
    );
  };
}
