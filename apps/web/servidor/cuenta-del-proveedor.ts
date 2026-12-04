import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  anularUnPagoACuenta,
  anularUnaRetencion,
  cargarLaCuentaDelProveedor,
  pagarACuenta,
  registrarUnAnticipo,
  type DependenciasDeCuentaDelProveedorWeb,
  type LoDeLaCuentaParaLaPantalla,
} from "../../../src/composicion/cuenta-del-proveedor-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import type { ResultadoDeCuenta } from "../ui/plantillas/compras/cuenta/resultado-de-cuenta";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { dependenciasDeSesion } from "./sesion";

/**
 * La cuenta del proveedor (Compras CP-2c-1): «Pagar a cuenta», «Registrar anticipo» y anular un pago o una retención. Finas a propósito (ADR-015, punto 2): la empresa y quién actúa salen de la SESIÓN, nunca del formulario ni de
 * la dirección; el proveedor, el pago, la retención y la CLAVE del intento (un UUID que fija la página al abrirse) se ligan con `.bind` y no viajan en un campo. Todo lo demás (permiso, alcance, repetición, caja) lo decide el servidor dentro
 * del caso de uso. Ninguna redirige: devuelven el resultado y la pantalla recarga la ficha. Leer NO escribe.
 */
const dependencias: DependenciasDeCuentaDelProveedorWeb = {
  casosDeUso: web.casosDeUsoDeCompras,
  consultas: web.consultasDeCompras,
  respuesta: dependenciasDeSesion.respuesta,
};

/** La clave de UN intento: la fija la página o la hoja al abrirse. Previene: que un doble toque o un reintento por red cortada paguen dos veces. */
export const nuevaClaveDeCuenta = (): string => crypto.randomUUID();

export type { LoDeLaCuentaParaLaPantalla };

export function cargarLaCuenta(
  contexto: ContextoOperativo,
  proveedorId: string,
): Promise<Respuesta<LoDeLaCuentaParaLaPantalla>> {
  return cargarLaCuentaDelProveedor(dependencias, contexto, proveedorId);
}

const terminar = (r: Respuesta<unknown>, ruta: string): ResultadoDeCuenta =>
  r.ok ? { estado: "HECHO", ruta } : { estado: "ERROR", error: r.error };

const textoDe = (datos: FormData, nombre: string): string => {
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

/** Las retenciones: una fila por `retTipo` con sus campos paralelos; lo que no se informó viaja vacío y la frontera lo descarta. */
function retencionesDe(datos: FormData): Record<string, string>[] {
  const campos = {
    tipo: textosDe(datos, "retTipo"),
    importe: textosDe(datos, "retImporte"),
    descripcion: textosDe(datos, "retDescripcion"),
    numeroDeCertificado: textosDe(datos, "retNumero"),
    fechaDelCertificado: textosDe(datos, "retFecha"),
    regimen: textosDe(datos, "retRegimen"),
    base: textosDe(datos, "retBase"),
    alicuota: textosDe(datos, "retAlicuota"),
    referencia: textosDe(datos, "retReferencia"),
  };
  return campos.tipo.map((tipo, i) => ({
    tipo,
    importe: campos.importe[i] ?? "",
    descripcion: campos.descripcion[i] ?? "",
    numeroDeCertificado: campos.numeroDeCertificado[i] ?? "",
    fechaDelCertificado: campos.fechaDelCertificado[i] ?? "",
    regimen: campos.regimen[i] ?? "",
    base: campos.base[i] ?? "",
    alicuota: campos.alicuota[i] ?? "",
    referencia: campos.referencia[i] ?? "",
  }));
}

/** La caja y el motivo solo viajan con efectivo: ausentes son `undefined` (no «vacío»). */
function cajaDe(datos: FormData): Record<string, string> {
  const cajaId = textoOpcionalDe(datos, "cajaId");
  const motivo = textoOpcionalDe(datos, "motivoDeCaja");
  return {
    ...(cajaId === undefined || cajaId === "" ? {} : { cajaId }),
    ...(motivo === undefined || motivo === "" ? {} : { motivo }),
  };
}

/** Las facturas elegidas: una fila por `facturaId` con su `facturaImporte`; sin ninguna y con `loMasAntiguo` el servidor reparte. */
function facturasDe(datos: FormData): { comprobanteId: string; importe: string }[] {
  const ids = textosDe(datos, "facturaId");
  const importes = textosDe(datos, "facturaImporte");
  return ids
    .map((comprobanteId, i) => ({ comprobanteId, importe: importes[i] ?? "" }))
    .filter((f) => f.importe !== "");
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
        ...(modo === "ELEGIR" ? { imputaciones: facturasDe(datos) } : { loMasAntiguo: true }),
      }),
    ),
    ruta,
  );
}

/** El reparto del anticipo: una fila por `sucursalId` (vacío = «sin sucursal») con su `porcentaje`. */
function repartoDe(datos: FormData): { sucursalId: string | null; porcentaje: string }[] {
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
  return terminar(
    await conLaEmpresa((contexto) =>
      anularUnPagoACuenta(dependencias, contexto, {
        clave,
        pagoId,
        motivo: textoDe(datos, "motivo"),
      }),
    ),
    ruta,
  );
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
