import "server-only";
import type { ErrorDeDevolucion } from "../../../src/modulos/compras/publico";
import { rechazoDeAnular } from "./devolucion-en-caja";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  anularUnPagoACuenta,
  anularUnaRetencion,
  aplicarUnAnticipo,
  cargarLaCuentaDelProveedor,
  cargarLosAnticiposDelComprobante,
  deshacerUnaAplicacion,
  completarLosDatosDeUnaRetencion,
  pagarACuenta,
  registrarUnAnticipo,
  retencionesConDatosIncompletos,
  type DependenciasDeCuentaDelProveedorWeb,
  type LoDeLaCuentaParaLaPantalla,
  type RetencionesIncompletasParaLaPantalla,
  type AnticiposParaLaPantalla,
  type AplicacionesDelComprobanteParaLaPantalla,
} from "../../../src/composicion/cuenta-del-proveedor-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import type { ResultadoDeCuenta } from "../ui/plantillas/compras/cuenta/resultado-de-cuenta";
import { web } from "./composicion";
import { accionesDeLaCuentaDelProveedor } from "./acciones-de-la-cuenta-del-proveedor";
import { conLaEmpresa } from "./con-la-empresa";
import { cargarLasSucursalesDelGasto } from "./gastos";
import {
  cargarLasCajasParaPagar,
  hayModuloDeCaja,
  facturasConDiferenciasSinResolver,
  hoyParaElPago,
} from "./pago-de-factura";
import { dependenciasDeSesion } from "./sesion";
import { loQueSeVioDe, respuestasSobrePedidosDe } from "./respuestas-sobre-pedidos";

/**
 * La cuenta del proveedor (Compras CP-2c-1): «Pagar a cuenta», «Registrar anticipo» y anular un pago o una retención. Finas a propósito (ADR-015, punto 2): la empresa y quién actúa salen de la SESIÓN, nunca del formulario ni de la dirección; el proveedor, el pago, la retención y la CLAVE del intento (un UUID que fija la página al abrirse) se ligan con `.bind` y no viajan en un campo. Todo lo demás (permiso, alcance, repetición, caja) lo decide el servidor dentro
 * del caso de uso. Ninguna redirige: devuelven el resultado y la pantalla recarga la ficha. Leer NO escribe.
 */
const dependencias: DependenciasDeCuentaDelProveedorWeb = {
  casosDeUso: web.casosDeUsoDeCompras,
  consultas: web.consultasDeCompras,
  respuesta: dependenciasDeSesion.respuesta,
};

/** La clave de UN intento: la fija la página o la hoja al abrirse. Previene: que un doble toque o un reintento por red cortada paguen dos veces. */
/** El día de hoy en Argentina (`AAAA-MM-DD`), con el reloj del servidor: el tope de la fecha del certificado. `null` si no se pudo leer. */
export function hoyDeLaCuenta(): string | null {
  return hoyParaElPago(new Date());
}

export const nuevaClaveDeCuenta = (): string => crypto.randomUUID();

export type {
  AnticiposParaLaPantalla,
  AplicacionesDelComprobanteParaLaPantalla,
  LoDeLaCuentaParaLaPantalla,
  RetencionesIncompletasParaLaPantalla,
};

export function cargarLaCuenta(
  contexto: ContextoOperativo,
  proveedorId: string,
): Promise<Respuesta<LoDeLaCuentaParaLaPantalla>> {
  return cargarLaCuentaDelProveedor(dependencias, contexto, proveedorId);
}

/**
 * Todo lo que necesita la sección «Pagos» de la ficha: los permisos, los pagos, las facturas abiertas, las sucursales del alcance, las cajas abiertas y el día de hoy. `null` si la persona no tiene ningún permiso de la cuenta o si no se pudo
 * leer (sin alcance sobre todas las sucursales, sin permiso, sin «hoy»): la sección no se dibuja (todo nace cerrado) y la ficha sigue igual. Leer NO escribe.
 */
export async function cargarLoDeLaCuenta(contexto: ContextoOperativo, proveedorId: string) {
  const permisos = await accionesDeLaCuentaDelProveedor(contexto);
  if (!permisos.pagar && !permisos.anularPago) return null;
  const hoy = hoyParaElPago(new Date());
  if (hoy === null) return null;
  const cuenta = await cargarLaCuenta(contexto, proveedorId);
  if (!cuenta.ok) return null;
  const admiteEfectivo = permisos.pagar && (await hayModuloDeCaja(contexto));
  const cajas = admiteEfectivo ? await cargarLasCajasParaPagar(contexto) : null;
  return {
    permisos,
    hoy,
    pagos: cuenta.dato.pagos,
    anticipos: cuenta.dato.anticipos,
    facturas: cuenta.dato.facturas,
    pedidos: cuenta.dato.pedidos,
    conDiferencias: permisos.pagar
      ? await facturasConDiferenciasSinResolver(
          contexto,
          cuenta.dato.facturas.map((factura) => factura.comprobanteId),
        )
      : new Set<string>(),
    sucursales: await cargarLasSucursalesDelGasto(contexto),
    admiteEfectivo,
    cajas: cajas !== null && cajas.ok ? cajas.dato.cajas : [],
  };
}

/** La ruta a la que vuelve la pantalla es siempre una dirección propia de la app (`/…`, nunca `//host` ni `javascript:`): defensa en profundidad, aunque hoy la fija la página y viaja cifrada. */
const esRutaPropia = (ruta: string): boolean =>
  /^\/(?!\/)[\w\-./[\]%]*(\?[\w\-./%=&]*)?$/.test(ruta);

export const terminar = (r: Respuesta<unknown>, ruta: string): ResultadoDeCuenta =>
  r.ok && esRutaPropia(ruta)
    ? { estado: "HECHO", ruta }
    : r.ok
      ? { estado: "HECHO", ruta: "/" }
      : { estado: "ERROR", error: r.error };

export const textoDe = (datos: FormData, nombre: string): string => {
  const valor = datos.get(nombre);
  return typeof valor === "string" ? valor : "";
};
const textosDe = (datos: FormData, nombre: string): string[] =>
  datos.getAll(nombre).map((v) => (typeof v === "string" ? v : ""));
const textoOpcionalDe = (datos: FormData, nombre: string): string | undefined => {
  const valor = datos.get(nombre);
  return typeof valor === "string" ? valor : undefined;
};

/** Los medios: una fila por `medio` con su `importe`, en el orden del formulario; la fila sin nada no cuenta. */
function mediosDe(datos: FormData): { medio: string; importe: string }[] {
  const medios = textosDe(datos, "medio");
  const importes = textosDe(datos, "importe");
  return medios
    .map((medio, i) => ({ medio, importe: importes[i] ?? "" }))
    .filter((m) => m.medio !== "" || m.importe !== "");
}

const CAMPOS_DE_RETENCION = [
  "tipo",
  "importe",
  "descripcion",
  "numero",
  "fecha",
  "regimen",
  "base",
  "alicuota",
  "referencia",
] as const;
const FORMA_DEL_CAMPO_DE_RETENCION = new RegExp(
  `^ret_(\\d{1,6})_(${CAMPOS_DE_RETENCION.join("|")})$`,
);

/**
 * Las retenciones: cada campo viaja como `ret_<fila>_<campo>` y solo los de las filas que existen (una fila agregada y quitada no deja huecos que desalineen los demás); lo que no se informó es vacío y la frontera lo
 * descarta. Se leen por el número de fila, en orden.
 */
function retencionesDe(datos: FormData): Record<string, string>[] {
  const filas = new Map<number, Partial<Record<(typeof CAMPOS_DE_RETENCION)[number], string>>>();
  for (const [clave, valor] of datos.entries()) {
    const m = FORMA_DEL_CAMPO_DE_RETENCION.exec(clave);
    if (m === null || typeof valor !== "string") continue;
    const fila = Number(m[1]);
    filas.set(fila, { ...filas.get(fila), [m[2] as (typeof CAMPOS_DE_RETENCION)[number]]: valor });
  }
  return [...filas.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, f]) => ({
      tipo: f.tipo ?? "",
      importe: f.importe ?? "",
      descripcion: f.descripcion ?? "",
      numeroDeCertificado: f.numero ?? "",
      fechaDelCertificado: f.fecha ?? "",
      regimen: f.regimen ?? "",
      base: f.base ?? "",
      alicuota: f.alicuota ?? "",
      referencia: f.referencia ?? "",
    }));
}

/** La caja y el motivo solo viajan con efectivo: ausentes son `undefined` (no «vacío»). */
function cajaDe(datos: FormData): Record<string, string | boolean> {
  const cajaId = textoOpcionalDe(datos, "cajaId");
  const motivo = textoOpcionalDe(datos, "motivoDeCaja");
  return {
    ...(cajaId === undefined || cajaId === "" ? {} : { cajaId }),
    ...(motivo === undefined || motivo === "" ? {} : { motivo }),
    ...(datos.get("confirmaEfectivoNegativo") === "si" ? { confirmaEfectivoNegativo: true } : {}),
  };
}

/** Las facturas elegidas: un campo `factura:<id>` con su importe por cada una (solo viajan las elegidas); sin ninguna y con `loMasAntiguo` el servidor reparte. */
function facturasDe(datos: FormData): { comprobanteId: string; importe: string }[] {
  const salida: { comprobanteId: string; importe: string }[] = [];
  for (const [clave, valor] of datos.entries()) {
    if (!clave.startsWith("factura:") || typeof valor !== "string" || valor === "") continue;
    salida.push({ comprobanteId: clave.slice("factura:".length), importe: valor });
  }
  return salida;
}

export async function pagarACuentaDelProveedor(
  proveedorId: string,
  clave: string,
  ruta: string,
  datos: FormData,
): Promise<ResultadoDeCuenta> {
  const modo = textoDe(datos, "modo");
  return terminar(
    await conLaEmpresa((contexto) =>
      pagarACuenta(dependencias, contexto, {
        clave,
        proveedorId,
        fechaDePago: textoDe(datos, "fecha"),
        medios: mediosDe(datos),
        retenciones: retencionesDe(datos),
        ...cajaDe(datos),
        ...respuestasSobrePedidosDe(datos),
        ...loQueSeVioDe(datos),
        ...(modo === "ELEGIR" ? { imputaciones: facturasDe(datos) } : { loMasAntiguo: true }),
      }),
    ),
    ruta,
  );
}

/** El reparto del anticipo: una fila por `sucursalId` (vacío = «sin sucursal») con su `porcentaje`. */
export function repartoDe(datos: FormData): { sucursalId: string | null; porcentaje: string }[] {
  const sucursales = textosDe(datos, "sucursalId");
  const porcentajes = textosDe(datos, "porcentaje");
  return sucursales.map((s, i) => ({
    sucursalId: s === "" ? null : s,
    porcentaje: porcentajes[i] ?? "",
  }));
}

export async function registrarElAnticipoDelProveedor(
  proveedorId: string,
  clave: string,
  ruta: string,
  datos: FormData,
): Promise<ResultadoDeCuenta> {
  return terminar(
    await conLaEmpresa((contexto) =>
      registrarUnAnticipo(dependencias, contexto, {
        clave,
        proveedorId,
        fechaDePago: textoDe(datos, "fecha"),
        medios: mediosDe(datos),
        retenciones: retencionesDe(datos),
        reparto: repartoDe(datos),
        ...cajaDe(datos),
      }),
    ),
    ruta,
  );
}

export async function anularElPagoACuentaDelProveedor(
  pagoId: string,
  clave: string,
  ruta: string,
  datos: FormData,
): Promise<ResultadoDeCuenta> {
  const devolverEnCajaId = textoDe(datos, "devolverEnCajaId");
  let rechazo: ErrorDeDevolucion | null = null;
  const r = await conLaEmpresa((contexto) =>
    anularUnPagoACuenta(
      dependencias,
      contexto,
      {
        clave,
        pagoId,
        motivo: textoDe(datos, "motivo"),
        ...(devolverEnCajaId === "" ? {} : { devolverEnCajaId }),
      },
      (e) => {
        rechazo = e;
      },
    ),
  );
  return r.ok ? terminar(r, ruta) : rechazoDeAnular(r.error, rechazo);
}

export async function anularLaRetencionDelPago(
  retencionId: string,
  clave: string,
  ruta: string,
  datos: FormData,
): Promise<ResultadoDeCuenta> {
  return terminar(
    await conLaEmpresa((contexto) =>
      anularUnaRetencion(dependencias, contexto, {
        clave,
        retencionId,
        motivo: textoDe(datos, "motivo"),
      }),
    ),
    ruta,
  );
}

const unSoloTexto = (valor: string | string[] | undefined): string | undefined =>
  typeof valor === "string" && valor !== "" ? valor : undefined;

/**
 * El listado de retenciones con datos incompletos: de la dirección solo salen el período (`desde`, `hasta`) y el cursor (`despues`), que la frontera valida; la empresa y quién mira salen de la sesión. Con alcance menor que todas las
 * sucursales o sin permiso, el genérico (nunca una lista que parezca completa). Leer NO escribe.
 */
export function cargarLasRetencionesIncompletas(
  contexto: ContextoOperativo,
  parametros: Readonly<Record<string, string | string[] | undefined>>,
): Promise<Respuesta<RetencionesIncompletasParaLaPantalla>> {
  const desde = unSoloTexto(parametros["desde"]);
  const hasta = unSoloTexto(parametros["hasta"]);
  const despuesDe = unSoloTexto(parametros["despues"]);
  return retencionesConDatosIncompletos(dependencias, contexto, {
    ...(desde === undefined ? {} : { desde }),
    ...(hasta === undefined ? {} : { hasta }),
    ...(despuesDe === undefined ? {} : { despuesDe }),
  });
}

/** Lo que se informó al completar: lo vacío no viaja (no es «borrar»); el motivo solo si se pisa algo ya informado. */
const CAMPOS_AL_COMPLETAR = [
  ["numeroDeCertificado", "numero"],
  ["fechaDelCertificado", "fecha"],
  ["regimen", "regimen"],
  ["base", "base"],
  ["alicuota", "alicuota"],
  ["referencia", "referencia"],
  ["motivo", "motivo"],
] as const;

export async function completarLosDatosDeLaRetencion(
  retencionId: string,
  versionVista: number,
  clave: string,
  ruta: string,
  datos: FormData,
): Promise<ResultadoDeCuenta> {
  const informados = Object.fromEntries(
    CAMPOS_AL_COMPLETAR.map(
      ([campo, nombre]) => [campo, textoDe(datos, nombre).trim()] as const,
    ).filter(([, valor]) => valor !== ""),
  );
  return terminar(
    await conLaEmpresa((contexto) =>
      completarLosDatosDeUnaRetencion(dependencias, contexto, {
        clave,
        retencionId,
        versionVista,
        ...informados,
      }),
    ),
    ruta,
  );
}

/**
 * Lo del detalle de una factura o un gasto para aplicar y deshacer anticipos: lo aplicado, lo que falta pagar y los anticipos del proveedor. `null` si la persona no puede pagar ni anular, o si no se pudo leer (sin alcance sobre todas las
 * sucursales, comprobante que no es de la empresa): el detalle sigue igual, sin la sección (todo nace cerrado). Leer NO escribe.
 */
export async function cargarLoDeLosAnticiposDelComprobante(
  contexto: ContextoOperativo,
  comprobanteId: string,
) {
  const permisos = await accionesDeLaCuentaDelProveedor(contexto);
  if (!permisos.pagar && !permisos.anularPago) return null;
  const leido = await cargarLosAnticiposDelComprobante(dependencias, contexto, comprobanteId);
  return leido.ok ? { permisos, ...leido.dato } : null;
}

/**
 * Aplicar un anticipo: el pago o el comprobante (uno de los dos, según desde dónde se abre la hoja) y la clave del intento se ligan con `.bind`; el otro lo elige la persona en la hoja y viaja como `pagoId` o `comprobanteId`; el
 * importe como texto. Lo que se ligó manda sobre lo que venga en el formulario.
 */
export async function aplicarElAnticipoDelProveedor(
  fijo: Readonly<{ pagoId?: string; comprobanteId?: string }>,
  clave: string,
  ruta: string,
  datos: FormData,
): Promise<ResultadoDeCuenta> {
  return terminar(
    await conLaEmpresa((contexto) =>
      aplicarUnAnticipo(dependencias, contexto, {
        clave,
        pagoId: fijo.pagoId ?? textoDe(datos, "pagoId"),
        comprobanteId: fijo.comprobanteId ?? textoDe(datos, "comprobanteId"),
        importe: textoDe(datos, "importe"),
        ...respuestasSobrePedidosDe(datos),
      }),
    ),
    ruta,
  );
}

/** Deshacer lo aplicado de un anticipo contra un comprobante (todo lo aplicado de ese pago), con motivo. El pago, el comprobante y la clave se ligan con `.bind`. */
export async function deshacerLaAplicacionDelAnticipo(
  pagoId: string,
  comprobanteId: string,
  clave: string,
  ruta: string,
  datos: FormData,
): Promise<ResultadoDeCuenta> {
  return terminar(
    await conLaEmpresa((contexto) =>
      deshacerUnaAplicacion(dependencias, contexto, {
        clave,
        pagoId,
        comprobanteId,
        motivo: textoDe(datos, "motivo"),
      }),
    ),
    ruta,
  );
}
