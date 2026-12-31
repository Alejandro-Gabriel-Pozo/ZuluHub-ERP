import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { CLASE_DEL_AJUSTE_DE_SALDO, CLASE_DEL_REINTEGRO } from "../modulos/compras/publico";
import { importeATexto, importeDesdeTexto, restar } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import { personaId } from "../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { entradaDeProveedorDeLaCuenta } from "./entradas-de-cuenta-del-proveedor";
import {
  entradaDeAjustarSaldo,
  entradaDeAnularAjuste,
  entradaDeAnularReintegro,
  entradaDeProveedoresConSaldo,
  entradaDeRegistrarReintegro,
} from "./entradas-de-saldos-de-proveedores";
import { accionDeCompras } from "./errores-de-compras";
import type { CreditoReintegrable } from "./lectura-de-creditos-reintegrables";
import type { ListaDeProveedoresConSaldo } from "./tipos-de-lecturas-de-cuentas";
import type { Web } from "./web";

/**
 * Las pantallas de saldos de proveedores (Compras CP-5b; maqueta `cuenta-corriente-proveedores.html`): la lista de proveedores con saldo, la cuenta de un proveedor (cifras, facturas a pagar, estado de cuenta con quién y cuándo
 * y desglose por sucursal) y las dos escrituras, «Ajustar saldo» y anular un ajuste. Las LECTURAS no escriben. Las ESCRITURAS son del servidor: el permiso (`cuenta_de_proveedor.ajustar`), el alcance sobre todas las sucursales, la
 * transacción, la auditoría y la repetición los resuelve el caso de uso; esta capa solo lee el pedido con lista de permitidos y traduce el resultado.
 *  - **Repetido no es error**: la misma clave y el mismo contenido devuelven lo hecho (`yaExistia`); la pantalla lo muestra como éxito. La misma clave con otro contenido es el genérico.
 *  - Todo rechazo (sin permiso, alcance menor que todas las sucursales, proveedor ajeno o inexistente) sale con el genérico de compras, sin texto por motivo y sin distinguir el porqué.
 *  - **Quién** es el correo de la persona (`personasParaMostrar`, una sola vez por cuenta); nunca su id. Si identidad no deja ver a las personas, el correo sale en `null` y no se inventa un nombre.
 *  - Los importes salen como texto decimal en pesos (nunca `number`); las horas, en hora de Argentina (UTC-3).
 * La empresa y quién actúa salen de la sesión, nunca del pedido. Chequeo: `test/integracion/compras-saldos-web.test.ts`.
 */

export type DependenciasDeSaldosDeProveedoresWeb = Readonly<{
  lecturas: () => Pick<
    ReturnType<Web["cuentaDelProveedor"]>,
    | "proveedoresConSaldo"
    | "estadoDeCuentaDelProveedor"
    | "facturasAPagarDelProveedor"
    | "saldoPorSucursalDelProveedor"
    | "creditosReintegrablesDelProveedor"
  >;
  casosDeUso: () => Pick<
    ReturnType<Web["casosDeUsoDeCompras"]>,
    | "ajustarSaldoDeProveedor"
    | "anularAjusteDeSaldo"
    | "registrarReintegroDeProveedor"
    | "anularReintegro"
  >;
  consultasDeIdentidad: () => Pick<ReturnType<Web["consultasDeIdentidad"]>, "personasParaMostrar">;
  respuesta: DependenciasDeRespuesta;
}>;

/** Los motivos con los que identidad no deja ver a las personas: la cuenta sale igual, con el correo en `null`. Cualquier otro fallo (base, entrada) no se esconde. */
const MOTIVOS_DE_RECHAZO: ReadonlySet<string> = new Set([
  "MODULO_EN_DESARROLLO",
  "MODULO_NO_ACTIVO",
  "MODULO_EN_SOLO_LECTURA",
  "SIN_CAPACIDAD",
  "SIN_PERMISO",
]);
/** Cuántos ids acepta `personasParaMostrar` por pedido (su tope). */
const PERSONAS_POR_PEDIDO = 100;

export type ListaDeProveedoresConSaldoParaLaPantalla = ListaDeProveedoresConSaldo;

/** La lista de proveedores con saldo. Una lectura: no escribe. Con alcance menor que todas las sucursales o sin permiso, el genérico (nunca una lista que parezca completa). */
export function cargarLosProveedoresConSaldo(
  d: DependenciasDeSaldosDeProveedoresWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ListaDeProveedoresConSaldoParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeProveedoresConSaldo,
    (entrada) => d.lecturas().proveedoresConSaldo(contexto, entrada),
    (s) => s,
  );
}

export type MovimientoParaLaPantalla = Readonly<{
  asientoId: string;
  /** La clase del libro (`CARGO_DE_FACTURA_DE_COMPRA`, `PAGO_A_PROVEEDOR`, `AJUSTE_DE_SALDO`…): la pantalla la traduce a un texto aprobado. */
  clase: string;
  naturaleza: "ORIGINAL" | "ANULACION";
  /** Con su signo: positivo suma lo que se debe, negativo lo resta. */
  importe: string;
  saldoAcumulado: string;
  /** La fecha del comprobante (`AAAA-MM-DD`). */
  fechaNegocio: string;
  /** Cuándo se registró, en hora de Argentina (`AAAA-MM-DDTHH:MM:SS-03:00`): el día de Argentina de un registro de las 23:30 es el suyo, no el siguiente en UTC. */
  registradoEnArgentina: string;
  /** El correo de quien lo registró; `null` si identidad no deja verlo. Nunca el id. */
  registradoPorCorreo: string | null;
  /** El motivo, en un ajuste y en su anulación. */
  detalle: string | null;
  /** `true` SOLO en el movimiento original que ya tiene su anulación; el registro que anula nunca lleva la marca. */
  anulado: boolean;
  /** Si es el registro que anula a otro movimiento: cuál (clase, importe y cuándo se registró, en hora de Argentina). */
  anula: Readonly<{ clase: string; importe: string; registradoEnArgentina: string }> | null;
  /** `true` solo en un ajuste manual vigente (ni anulado ni el registro que anula): se anula desde la pantalla con `anularAjusteDeSaldo`. */
  anulable: boolean;
  /** `true` solo en un reintegro vigente (ni anulado ni el registro que anula): se anula desde la pantalla con `anularReintegro`, con `origenId` como reintegro. */
  reintegroAnulable: boolean;
  /** De qué viene el movimiento (`compras.factura`, `compras.pago`…) y su id: la pantalla lo usa para nombrar la factura; no es un dato de una persona. */
  origenTipo: string;
  origenId: string;
}>;

export type CuentaDelProveedorParaLaPantalla = Readonly<{
  proveedorId: string;
  /** El día (Argentina, `AAAA-MM-DD`) al que se calculó «vencida». */
  alDia: string;
  /** Lo que se le debe y lo que queda a favor; el saldo es `debemos − a favor`. Texto decimal en pesos. */
  debemos: string;
  aFavor: string;
  saldo: string;
  facturas: readonly Readonly<{
    comprobanteId: string;
    tipo: string | null;
    puntoDeVenta: number | null;
    numero: number | null;
    venceEl: string | null;
    total: string;
    pendiente: string;
    vencida: boolean;
  }>[];
  movimientos: readonly MovimientoParaLaPantalla[];
  /** `true`: había más movimientos que los que muestra el estado de cuenta (se muestran los más recientes; el saldo de cada uno sigue siendo el real). */
  recortado: boolean;
  /** `null` = «sin sucursal». La suma de `saldo` es exactamente el saldo. */
  sucursales: readonly Readonly<{ sucursalId: string | null; saldo: string }>[];
  /** Los saldos a favor que se pueden reintegrar (anticipo, excedente de un pago, nota de crédito sin aplicar), del más antiguo al más nuevo: de ahí elige la persona en «Recuperar saldo a favor». */
  creditosReintegrables: readonly CreditoReintegrable[];
}>;

/**
 * La cuenta de un proveedor: sus facturas a pagar, su estado de cuenta (con quién y cuándo) y el desglose por sucursal. Una lectura: no escribe. Sin permiso, con alcance menor que todas las sucursales o con un proveedor que
 * no existe, que es de otra empresa o que no es proveedor, el genérico (no se distingue).
 */
export function cargarLaCuentaDeUnProveedor(
  d: DependenciasDeSaldosDeProveedoresWeb,
  contexto: ContextoOperativo,
  proveedorId: string,
): Promise<Respuesta<CuentaDelProveedorParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    { proveedorId },
    entradaDeProveedorDeLaCuenta,
    async (entrada): Promise<Resultado<CuentaDelProveedorParaLaPantalla, unknown>> => {
      const facturas = await d.lecturas().facturasAPagarDelProveedor(contexto, entrada);
      if (!facturas.ok) return facturas;
      const estado = await d.lecturas().estadoDeCuentaDelProveedor(contexto, entrada);
      if (!estado.ok) return estado;
      const sucursales = await d.lecturas().saldoPorSucursalDelProveedor(contexto, entrada);
      if (!sucursales.ok) return sucursales;
      const creditos = await d.lecturas().creditosReintegrablesDelProveedor(contexto, entrada);
      if (!creditos.ok) return creditos;
      // Un proveedor que no existe, de otra empresa o sin el rol sale `null` en las cuatro lecturas: el genérico.
      if (
        facturas.valor === null ||
        estado.valor === null ||
        sucursales.valor === null ||
        creditos.valor === null
      ) {
        return err("CUENTA_NO_ENCONTRADA");
      }
      const ids = [...new Set(estado.valor.movimientos.map((m) => m.registradoPor))];
      const correos = new Map<string, string>();
      for (let i = 0; i < ids.length; i += PERSONAS_POR_PEDIDO) {
        const personas = await d
          .consultasDeIdentidad()
          .personasParaMostrar(contexto, { ids: ids.slice(i, i + PERSONAS_POR_PEDIDO) });
        if (personas.ok) {
          for (const [id, correo] of personas.valor) correos.set(id, correo);
          continue;
        }
        if (!(typeof personas.error === "string" && MOTIVOS_DE_RECHAZO.has(personas.error))) {
          return err(personas.error);
        }
      }
      const debemos = facturas.valor.aPagar;
      const saldo = sucursales.valor.saldo;
      return ok({
        proveedorId: estado.valor.proveedorId,
        alDia: facturas.valor.alDia,
        debemos,
        // Lo a favor es lo que sobra de lo que se debe: el libro garantiza `debemos − a favor = saldo`.
        aFavor: importeATexto(
          restar(importeDesdeTexto(ARS, debemos), importeDesdeTexto(ARS, saldo)),
        ),
        saldo,
        facturas: facturas.valor.facturas,
        movimientos: estado.valor.movimientos.map((m) => ({
          asientoId: m.asientoId,
          clase: m.clase,
          naturaleza: m.naturaleza,
          importe: m.importe,
          saldoAcumulado: m.saldoAcumulado,
          fechaNegocio: m.fechaNegocio,
          registradoEnArgentina: m.registradoEnArgentina,
          registradoPorCorreo: correos.get(personaId(m.registradoPor)) ?? null,
          detalle: m.detalle,
          anulado: m.anulado,
          anula:
            m.anula === null
              ? null
              : {
                  clase: m.anula.clase,
                  importe: m.anula.importe,
                  registradoEnArgentina: m.anula.registradoEnArgentina,
                },
          anulable:
            m.clase === CLASE_DEL_AJUSTE_DE_SALDO && m.naturaleza === "ORIGINAL" && !m.anulado,
          reintegroAnulable:
            m.clase === CLASE_DEL_REINTEGRO && m.naturaleza === "ORIGINAL" && !m.anulado,
          origenTipo: m.origenTipo,
          origenId: m.origenId,
        })),
        recortado: estado.valor.recortado,
        sucursales: sucursales.valor.sucursales,
        creditosReintegrables: creditos.valor.creditos,
      });
    },
    (s) => s,
  );
}

export type AjusteParaLaPantalla = Readonly<{
  ajusteId: string;
  /** `true`: era el mismo pedido de un envío anterior (doble toque, reintento): no se escribió ni se auditó nada de nuevo. */
  yaExistia: boolean;
}>;

/** «Ajustar saldo»: «Debemos más» o «Debemos menos», con motivo siempre y el reparto a mano por sucursal. Repetido es éxito (`yaExistia`). */
export function ajustarElSaldo(
  d: DependenciasDeSaldosDeProveedoresWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<AjusteParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeAjustarSaldo,
    (entrada) => d.casosDeUso().ajustarSaldoDeProveedor(contexto, entrada),
    (s) => ({ ajusteId: s.ajusteId, yaExistia: s.yaExistia }),
  );
}

export type AnulacionDeAjusteParaLaPantalla = Readonly<{ yaExistia: boolean }>;

/** Anular un ajuste, con motivo: el original queda y se agrega el registro que lo anula. Repetido es éxito (`yaExistia`). */
export function anularUnAjusteDeSaldo(
  d: DependenciasDeSaldosDeProveedoresWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<AnulacionDeAjusteParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeAnularAjuste,
    (entrada) => d.casosDeUso().anularAjusteDeSaldo(contexto, entrada),
    (s) => ({ yaExistia: s.yaExistia }),
  );
}

export type ReintegroParaLaPantalla = Readonly<{
  reintegroId: string;
  /** `true`: era el mismo pedido de un envío anterior (doble toque, reintento): no se escribió ni se auditó nada de nuevo. */
  yaExistia: boolean;
}>;

/** «Recuperar saldo a favor»: el proveedor devolvió plata de un saldo a favor, por un medio; el efectivo entra a la caja abierta elegida (CP-4b). Repetido es éxito (`yaExistia`). */
export function registrarUnReintegro(
  d: DependenciasDeSaldosDeProveedoresWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ReintegroParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeRegistrarReintegro,
    async (entrada) => {
      const r = await d.casosDeUso().registrarReintegroDeProveedor(contexto, {
        clave: entrada.clave,
        proveedorId: entrada.proveedorId,
        fecha: entrada.fecha,
        medios: [{ medio: entrada.medio, importe: entrada.importe }],
        creditos: [{ ...entrada.credito, importe: entrada.importe }],
        motivo: entrada.motivo,
        // La caja viaja tal cual y sin completar nada: sin motivo o con otro medio que no es efectivo, el servidor lo rechaza.
        ...(entrada.cajaId === undefined
          ? {}
          : { ingresoDeCaja: { cajaId: entrada.cajaId, motivo: entrada.motivoDeCaja ?? "" } }),
      });
      // En un reintegro, «no alcanza lo disponible» es algo que la persona puede corregir: se dice (el mismo error al aplicar un anticipo sigue como estaba).
      return !r.ok && r.error === "APLICACION_EXCEDE_LO_DISPONIBLE"
        ? err("COMPRAS_REINTEGRO_SUPERA_EL_SALDO")
        : r;
    },
    (s) => ({ reintegroId: s.reintegroId, yaExistia: s.yaExistia }),
  );
}

export type AnulacionDeReintegroParaLaPantalla = Readonly<{ yaExistia: boolean }>;

/** Anular un reintegro, con motivo: el original queda y se agrega el registro que lo anula; el saldo a favor vuelve a estar disponible. Repetido es éxito (`yaExistia`). */
export function anularUnReintegro(
  d: DependenciasDeSaldosDeProveedoresWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<AnulacionDeReintegroParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeAnularReintegro,
    (entrada) => d.casosDeUso().anularReintegro(contexto, entrada),
    (s) => ({ yaExistia: s.yaExistia }),
  );
}
