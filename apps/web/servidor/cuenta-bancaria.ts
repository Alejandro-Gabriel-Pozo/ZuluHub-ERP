import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  cargarLaCuentaBancaria,
  confirmarLaCuentaBancaria,
  leerElEstadoDeLaCuentaBancaria,
  leerLaCuentaBancaria,
  leerLosProveedoresConCuenta,
  marcarLaCuentaConProblema,
  type CuentaBancariaParaLaFicha,
  type DependenciasDeCuentaBancariaWeb,
} from "../../../src/composicion/cuenta-bancaria-web";
import { texto } from "../../../src/capacidades/vocabulario/vocabulario";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import type { AvisoDeCbu } from "../ui/plantillas/compras/proveedor/AvisoDeCbuFaltante";
import { rutaDeLaFichaDelProveedor } from "../ui/plantillas/compras/proveedor/modelo-de-ficha-de-proveedor";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { textoDe } from "./formularios-de-caja";
import { dependenciasDeSesion } from "./sesion";

/**
 * La cuenta bancaria del proveedor: fina (ADR-015). La empresa y quién actúa salen de la SESIÓN; el proveedor, la versión vista y la cuenta se ligan con `.bind`; permiso y validez los decide el servidor.
 * Leer NO escribe.
 */
const dependencias: DependenciasDeCuentaBancariaWeb = {
  casosDeUso: web.casosDeUsoDeCompras,
  consultas: web.consultasDeCompras,
  respuesta: dependenciasDeSesion.respuesta,
};

export type CuentaBancariaDeLaFicha =
  | Readonly<{ tipo: "COMPLETA"; datos: CuentaBancariaParaLaFicha }>
  | Readonly<{ tipo: "SOLO_ESTADO"; estado: CuentaBancariaParaLaFicha["estado"] }>;

/** Con el permiso, todo; sin él, solo el estado; sin poder leer ni el estado, `null` (no se muestra la sección). */
export async function cargarLaCuentaBancariaDeLaFicha(
  contexto: ContextoOperativo,
  proveedorId: string,
): Promise<CuentaBancariaDeLaFicha | null> {
  const completa = await leerLaCuentaBancaria(dependencias, contexto, proveedorId);
  if (completa.ok) return { tipo: "COMPLETA", datos: completa.dato };
  const estado = await leerElEstadoDeLaCuentaBancaria(dependencias, contexto, proveedorId);
  return estado.ok ? { tipo: "SOLO_ESTADO", estado: estado.dato } : null;
}

/** Los proveedores con alguna cuenta cargada, o `null` si no se puede saber (entonces no se avisa de nadie). */
export async function cargarLosProveedoresConCuenta(
  contexto: ContextoOperativo,
): Promise<readonly string[] | null> {
  const r = await leerLosProveedoresConCuenta(dependencias, contexto);
  return r.ok ? r.dato : null;
}

const terminar = (
  respuesta: Awaited<ReturnType<typeof cargarLaCuentaBancaria>>,
  proveedorId: string,
): ResultadoDeAccion => {
  if (!respuesta.ok) return { error: respuesta.error };
  revalidatePath(rutaDeLaFichaDelProveedor(proveedorId));
  redirect(rutaDeLaFichaDelProveedor(proveedorId));
};

export async function cargarLaCuentaDesdeLaFicha(
  proveedorId: string,
  versionVista: number,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return terminar(
    await conLaEmpresa((c) =>
      cargarLaCuentaBancaria(dependencias, c, {
        proveedorId,
        versionVista,
        titular: textoDe(datos, "titular"),
        cuitDelTitular: textoDe(datos, "cuitDelTitular"),
        banco: textoDe(datos, "banco"),
        cbu: textoDe(datos, "cbu"),
        alias: textoDe(datos, "alias"),
      }),
    ),
    proveedorId,
  );
}

/** El contacto elegido viaja como `MEDIO:valor`; lo que no tiene esa forma lo rechaza la frontera. */
export async function confirmarLaCuentaDesdeLaFicha(
  proveedorId: string,
  cuentaId: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const elegido = textoDe(datos, "contacto");
  const corte = elegido.indexOf(":");
  return terminar(
    await conLaEmpresa((c) =>
      confirmarLaCuentaBancaria(dependencias, c, {
        proveedorId,
        cuentaId,
        medio: elegido.slice(0, corte),
        contacto: elegido.slice(corte + 1),
        como: textoDe(datos, "como"),
        atendio: textoDe(datos, "atendio"),
        habladoEl: textoDe(datos, "habladoEl"),
        origenDelContacto: textoDe(datos, "origenDelContacto"),
        detalleDelOrigen: textoDe(datos, "detalleDelOrigen"),
      }),
    ),
    proveedorId,
  );
}

export async function marcarLaCuentaDesdeLaFicha(
  proveedorId: string,
  cuentaId: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return terminar(
    await conLaEmpresa((c) =>
      marcarLaCuentaConProblema(dependencias, c, {
        proveedorId,
        cuentaId,
        avisadoPor: textoDe(datos, "avisadoPor"),
        detalle: textoDe(datos, "detalle"),
      }),
    ),
    proveedorId,
  );
}

/** Lo que las pantallas de carga necesitan para avisar «Falta el CBU de este proveedor»; `null` si no se puede saber (no se avisa). */
export async function cargarElAvisoDeCbu(contexto: ContextoOperativo): Promise<AvisoDeCbu | null> {
  const conCuenta = await cargarLosProveedoresConCuenta(contexto);
  return conCuenta === null ? null : { conCuenta, texto: texto({}, "compras.cuentas.falta") };
}
