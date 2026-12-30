import "server-only";
import { errorDeCodigo, type Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  anularElSaldoInicial,
  cargarElSaldoInicial,
  hojaDelSaldoInicialWeb,
  type DependenciasDeSaldoInicialWeb,
  type HojaDelSaldoInicialParaLaPantalla,
} from "../../../src/composicion/saldo-inicial-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { puedeLaAccion } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";
import { sucursalDelPedido } from "./sucursal-elegida";

/** El saldo inicial de un cliente (0277): resuelve QUIÉN y DÓNDE (la sucursal de trabajo) y llama a `src/composicion/saldo-inicial-web.ts`. Permisos y reglas, en cada caso de uso. */
export type { HojaDelSaldoInicialParaLaPantalla };

type Hecho = Readonly<{ yaExistia: boolean }>;

const dependencias: DependenciasDeSaldoInicialWeb = {
  casos: () => web.saldoInicial(),
  respuesta: dependenciasDeSesion.respuesta,
};

export function leerLaHojaDelSaldoInicial(
  contexto: ContextoOperativo,
  parteId: string,
): Promise<Respuesta<HojaDelSaldoInicialParaLaPantalla>> {
  return hojaDelSaldoInicialWeb(dependencias, contexto, parteId);
}

export function cargarElSaldoInicialDelCliente(pedido: unknown): Promise<Respuesta<Hecho>> {
  return conLaEmpresa(async (contexto) => {
    const sucursal = await sucursalDelPedido(contexto);
    if (!sucursal.ok) return sucursal;
    if (sucursal.dato.efectiva === "") {
      return { ok: false, error: errorDeCodigo("CAJA_ACCION_NO_PERMITIDA") };
    }
    return cargarElSaldoInicial(dependencias, contexto, sucursal.dato.efectiva, pedido);
  });
}

export function anularElSaldoInicialDelCliente(pedido: unknown): Promise<Respuesta<Hecho>> {
  return conLaEmpresa((contexto) => anularElSaldoInicial(dependencias, contexto, pedido));
}

/** Solo decide si la ficha ofrece el enlace; el servidor vuelve a exigirlo. */
export function puedeCargarSaldoInicial(contexto: ContextoOperativo): Promise<boolean> {
  return puedeLaAccion(contexto, "cuenta_corriente.cargar_saldo_inicial");
}
