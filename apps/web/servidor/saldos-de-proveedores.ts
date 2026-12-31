import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  ajustarElSaldo,
  anularUnAjusteDeSaldo,
  anularUnReintegro,
  cargarLaCuentaDeUnProveedor,
  cargarLosProveedoresConSaldo,
  type CuentaDelProveedorParaLaPantalla,
  type DependenciasDeSaldosDeProveedoresWeb,
  type ListaDeProveedoresConSaldoParaLaPantalla,
  registrarUnReintegro,
} from "../../../src/composicion/saldos-de-proveedores-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { creditoDelValor } from "../ui/plantillas/compras/cuenta/modelo-de-reintegro";
import { textosDeSaldos } from "../ui/plantillas/compras/cuenta/textos-de-saldos";
import type { ResultadoDeCuenta } from "../ui/plantillas/compras/cuenta/resultado-de-cuenta";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { repartoDe, terminar, textoDe } from "./cuenta-del-proveedor";
import { cargarLasSucursalesDelGasto } from "./gastos";
import { errorConElPermisoQueFalta, permisosDeLaPersona } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";

/**
 * Las pantallas de saldos de proveedores (Compras CP-5b y CP-4a): la lista «Proveedores con saldo», la cuenta de un proveedor y las cuatro escrituras («Ajustar saldo», anular un ajuste, «Recuperar saldo a favor» y anular un reintegro). Finas a propósito (ADR-015, punto 2): la empresa y quién
 * actúa salen de la SESIÓN, nunca del formulario ni de la dirección; el proveedor o el ajuste, la CLAVE del intento (un UUID que fija la página al abrirse) y la ruta se ligan con `.bind` y no viajan en un campo. Todo lo demás (permiso,
 * alcance sobre todas las sucursales, repetición, auditoría) lo decide el servidor dentro del caso de uso o la lectura. Las escrituras no redirigen: devuelven el resultado y la pantalla recarga la ficha. Leer NO escribe.
 */
const dependencias: DependenciasDeSaldosDeProveedoresWeb = {
  lecturas: web.cuentaDelProveedor,
  casosDeUso: web.casosDeUsoDeCompras,
  consultasDeIdentidad: web.consultasDeIdentidad,
  respuesta: dependenciasDeSesion.respuesta,
};

export type { CuentaDelProveedorParaLaPantalla, ListaDeProveedoresConSaldoParaLaPantalla };

/** Lo que la persona puede hacer con los saldos, solo para ofrecer o esconder entradas y botones: cada lectura y cada acción vuelven a pasar por el guard y el alcance dentro de su transacción. Sin permisos leídos, todo cerrado. */
export type AccionesDeLosSaldos = Readonly<{
  /** `comprobantes_de_proveedor.pagar`: ver los saldos (solo gerente y administrador). */
  ver: boolean;
  /** `cuenta_de_proveedor.ajustar`: ajustar el saldo y anular un ajuste. */
  ajustar: boolean;
  /** `comprobantes_de_proveedor.pagar`: recuperar un saldo a favor (el mismo permiso que ver los saldos). */
  recuperar: boolean;
  /** `comprobantes_de_proveedor.anular_pago`: anular un reintegro. */
  anularReintegro: boolean;
}>;

export async function accionesDeLosSaldos(
  contexto: ContextoOperativo,
): Promise<AccionesDeLosSaldos> {
  const permisos = await permisosDeLaPersona(contexto);
  const puede = (
    accion:
      | "comprobantes_de_proveedor.pagar"
      | "comprobantes_de_proveedor.anular_pago"
      | "cuenta_de_proveedor.ajustar",
  ) => permisos !== null && permisos.acciones.includes(accion);
  return {
    ver: puede("comprobantes_de_proveedor.pagar"),
    ajustar: puede("cuenta_de_proveedor.ajustar"),
    recuperar: puede("comprobantes_de_proveedor.pagar"),
    anularReintegro: puede("comprobantes_de_proveedor.anular_pago"),
  };
}

/** La lista de proveedores con saldo. Sin permiso o con alcance menor que todas las sucursales, el genérico (nunca una lista que parezca completa). Leer NO escribe. */
export function cargarLaListaDeProveedoresConSaldo(
  contexto: ContextoOperativo,
): Promise<Respuesta<ListaDeProveedoresConSaldoParaLaPantalla>> {
  return cargarLosProveedoresConSaldo(dependencias, contexto, {});
}

/**
 * Todo lo que necesita la cuenta de un proveedor en su ficha: lo que puede hacer la persona, la cuenta (facturas a pagar, estado de cuenta, desglose) y los nombres de las sucursales. `null` si la persona no puede ver saldos o si no se
 * pudo leer (sin alcance sobre todas las sucursales, proveedor que no es de la empresa): la ficha sigue igual sin estas partes (todo nace cerrado). Leer NO escribe.
 */
export async function cargarLaCuentaParaLaFicha(contexto: ContextoOperativo, proveedorId: string) {
  const acciones = await accionesDeLosSaldos(contexto);
  if (!acciones.ver) return null;
  const cuenta = await cargarLaCuentaDeUnProveedor(dependencias, contexto, proveedorId);
  if (!cuenta.ok) return null;
  const sucursales = await cargarLasSucursalesDelGasto(contexto);
  return {
    acciones,
    cuenta: cuenta.dato,
    sucursales,
    nombresDeSucursales: new Map(sucursales.map((s) => [s.id, s.nombre])),
  };
}

/** «Ajustar saldo»: el proveedor, la clave del intento y la ruta se ligan con `.bind`; el formulario manda la dirección, el importe (texto decimal), el motivo y el reparto por sucursal (vacío = «sin sucursal»). */
export async function ajustarElSaldoDelProveedor(
  proveedorId: string,
  clave: string,
  ruta: string,
  datos: FormData,
): Promise<ResultadoDeCuenta> {
  return terminar(
    await conLaEmpresa((contexto) =>
      ajustarElSaldo(dependencias, contexto, {
        clave,
        proveedorId,
        direccion: textoDe(datos, "direccion"),
        importe: textoDe(datos, "importe"),
        motivo: textoDe(datos, "motivo"),
        reparto: repartoDe(datos),
      }),
    ),
    ruta,
  );
}

/** Anular un ajuste: el ajuste (el asiento que muestra el estado de cuenta), la clave del intento y la ruta se ligan con `.bind`; el formulario manda solo el motivo. */
export async function anularElAjusteDelProveedor(
  ajusteId: string,
  clave: string,
  ruta: string,
  datos: FormData,
): Promise<ResultadoDeCuenta> {
  return terminar(
    await conLaEmpresa((contexto) =>
      anularUnAjusteDeSaldo(dependencias, contexto, {
        clave,
        ajusteId,
        motivo: textoDe(datos, "motivo"),
      }),
    ),
    ruta,
  );
}

/**
 * «Recuperar saldo a favor»: el proveedor, la clave del intento y la ruta se ligan con `.bind`; el formulario manda el saldo elegido (`tipo:id:orden`, que acá se lee con lista de permitidos: lo que no tiene la forma viaja vacío y
 * el servidor lo rechaza), el medio, el importe (texto decimal), la fecha y el motivo. Con efectivo (CP-4b) manda además la caja elegida; el motivo del movimiento de caja es el rótulo aprobado «Reintegro del proveedor», del catálogo de
 * textos, no un campo del formulario. Sin efectivo, el servidor rechaza una caja de más.
 */
export async function recuperarElSaldoDelProveedor(
  proveedorId: string,
  clave: string,
  ruta: string,
  datos: FormData,
): Promise<ResultadoDeCuenta> {
  const cajaId = textoDe(datos, "cajaId");
  return terminar(
    await conLaEmpresa(async (contexto) => {
      const r = await registrarUnReintegro(dependencias, contexto, {
        clave,
        proveedorId,
        fecha: textoDe(datos, "fecha"),
        medio: textoDe(datos, "medio"),
        importe: textoDe(datos, "importe"),
        credito: creditoDelValor(textoDe(datos, "credito")),
        motivo: textoDe(datos, "motivo"),
        ...(cajaId === "" ? {} : { cajaId, motivoDeCaja: textosDeSaldos().reintegroDelProveedor }),
      });
      // El rechazo por permiso sale con su nombre, para saber a quién pedírselo (DEC-PAN-138).
      return r.ok
        ? r
        : {
            ...r,
            error: await errorConElPermisoQueFalta(contexto, r.error, [
              "comprobantes_de_proveedor.pagar",
            ]),
          };
    }),
    ruta,
  );
}

/** Anular un reintegro: el reintegro (el que muestra el estado de cuenta), la clave del intento y la ruta se ligan con `.bind`; el formulario manda solo el motivo. */
export async function anularElReintegroDelProveedor(
  reintegroId: string,
  clave: string,
  ruta: string,
  datos: FormData,
): Promise<ResultadoDeCuenta> {
  return terminar(
    await conLaEmpresa((contexto) =>
      anularUnReintegro(dependencias, contexto, {
        clave,
        reintegroId,
        motivo: textoDe(datos, "motivo"),
      }),
    ),
    ruta,
  );
}
