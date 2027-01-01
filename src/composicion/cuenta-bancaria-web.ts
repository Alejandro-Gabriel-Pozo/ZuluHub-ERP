import { z } from "zod";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { CuentaBancariaDelProveedor, EstadoDeLaCuenta } from "../modulos/compras/publico";
import { hoyEnArgentina } from "../primitivas/tiempo/fecha-civil-hasta-hoy";
import { ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { identificador, leer, texto } from "./entradas-de-facturacion-lectura";
import { accionDeCompras } from "./errores-de-compras";
import type { Web } from "./web";

/**
 * La cuenta bancaria del proveedor en su ficha (0281): verla (con los números solo para quien tiene `cuentas_bancarias.gestionar`), cargarla, confirmarla y marcarla con problema. La empresa y quién actúa salen
 * de la sesión; permiso, alcance, validez y repetición los decide el caso de uso. Sale campo por campo. Chequeo: `test/integracion/compras-cuentas-bancarias.test.ts`.
 */
export type DependenciasDeCuentaBancariaWeb = Readonly<{
  casosDeUso: () => Pick<
    ReturnType<Web["casosDeUsoDeCompras"]>,
    "cargarCuentaBancaria" | "confirmarCuentaBancaria" | "marcarCuentaConProblema"
  >;
  consultas: () => Pick<
    ReturnType<Web["consultasDeCompras"]>,
    "cuentaBancariaDelProveedor" | "estadoDeLaCuentaBancaria" | "proveedoresConCuentaBancaria"
  >;
  respuesta: DependenciasDeRespuesta;
}>;

export type CuentaBancariaParaLaFicha = Readonly<{
  estado: EstadoDeLaCuenta;
  /** 0 si no hay ninguna: es la versión que se manda al cargar, para no pisar lo que cargó otra persona. */
  version: number;
  cuentaId: string | null;
  titular: string | null;
  cuitDelTitular: string | null;
  banco: string | null;
  cbu: string | null;
  alias: string | null;
  cuitNoCoincide: boolean;
  confirmadaCon: string | null;
  avisadoPor: string | null;
  detalleDelProblema: string | null;
  contactos: CuentaBancariaDelProveedor["contactos"];
  primeraConfirmacion: boolean;
  problemaAnterior: string | null;
  /** El día de hoy en Argentina: tope de «Fecha en que se habló». */
  hoy: string;
  ultimoPago: string | null;
}>;

const forma = z.strictObject({ proveedorId: identificador });

const diaDe = (ahora: Date): string => {
  const dia = hoyEnArgentina(ahora);
  return dia.ok ? dia.valor : "";
};

export function leerLaCuentaBancaria(
  d: DependenciasDeCuentaBancariaWeb,
  contexto: ContextoOperativo,
  proveedorId: string,
): Promise<Respuesta<CuentaBancariaParaLaFicha>> {
  return accionDeCompras(
    d.respuesta,
    { proveedorId },
    (crudo) => leer(forma, crudo),
    (entrada) => d.consultas().cuentaBancariaDelProveedor(contexto, entrada),
    (c) => ({
      estado: c.estado,
      version: c.cuenta?.version ?? 0,
      cuentaId: c.cuenta?.id ?? null,
      titular: c.cuenta?.titular ?? null,
      cuitDelTitular: c.cuenta?.cuitDelTitular ?? null,
      banco: c.cuenta?.banco ?? null,
      cbu: c.cuenta?.cbu ?? null,
      alias: c.cuenta?.alias ?? null,
      cuitNoCoincide: c.cuitNoCoincide,
      confirmadaCon: c.cuenta?.confirmacion?.contacto ?? null,
      avisadoPor: c.cuenta?.problema?.avisadoPor ?? null,
      detalleDelProblema: c.cuenta?.problema?.detalle ?? null,
      contactos: c.contactos,
      primeraConfirmacion: c.primeraConfirmacion,
      problemaAnterior: c.problemaAnterior,
      hoy: diaDe(contexto.ahora),
      ultimoPago: c.ultimoPago,
    }),
  );
}

/** El estado sin números, o `null` si no se puede leer (sin permiso de ver partes): no se muestra nada. */
export function leerElEstadoDeLaCuentaBancaria(
  d: DependenciasDeCuentaBancariaWeb,
  contexto: ContextoOperativo,
  proveedorId: string,
): Promise<Respuesta<EstadoDeLaCuenta>> {
  return accionDeCompras(
    d.respuesta,
    { proveedorId },
    (crudo) => leer(forma, crudo),
    (entrada) => d.consultas().estadoDeLaCuentaBancaria(contexto, entrada),
    (estado) => estado,
  );
}

export function leerLosProveedoresConCuenta(
  d: DependenciasDeCuentaBancariaWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly string[]>> {
  return accionDeCompras(
    d.respuesta,
    {},
    () => ok(null),
    () => d.consultas().proveedoresConCuentaBancaria(contexto),
    (ids) => ids,
  );
}

const formaDeCargar = z.strictObject({
  proveedorId: identificador,
  versionVista: z.number().int().min(0),
  titular: texto,
  cuitDelTitular: texto,
  banco: texto,
  cbu: texto,
  alias: texto,
});

export function cargarLaCuentaBancaria(
  d: DependenciasDeCuentaBancariaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    (entrada) => leer(formaDeCargar, entrada),
    (entrada) => d.casosDeUso().cargarCuentaBancaria(contexto, entrada),
    (hecho) => ({ yaEstaba: hecho.yaExistia }),
  );
}

const formaDeConfirmar = z.strictObject({
  proveedorId: identificador,
  cuentaId: identificador,
  medio: z.enum(["EMAIL", "TELEFONO"]),
  contacto: texto,
  como: texto,
  atendio: texto,
  habladoEl: texto,
  origenDelContacto: texto,
  detalleDelOrigen: texto,
});

export function confirmarLaCuentaBancaria(
  d: DependenciasDeCuentaBancariaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    (entrada) => leer(formaDeConfirmar, entrada),
    (entrada) => d.casosDeUso().confirmarCuentaBancaria(contexto, entrada),
    (hecho) => ({ yaEstaba: hecho.yaExistia }),
  );
}

const formaDeMarcar = z.strictObject({
  proveedorId: identificador,
  cuentaId: identificador,
  avisadoPor: texto,
  detalle: texto,
});

export function marcarLaCuentaConProblema(
  d: DependenciasDeCuentaBancariaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    (entrada) => leer(formaDeMarcar, entrada),
    (entrada) => d.casosDeUso().marcarCuentaConProblema(contexto, entrada),
    (hecho) => ({ yaEstaba: hecho.yaExistia }),
  );
}
