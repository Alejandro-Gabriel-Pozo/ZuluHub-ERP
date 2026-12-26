import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera } from "../../../contexto/estados";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import { ES_UUID, hoyDelPedido } from "../casos-de-uso/comun";
import type { DependenciasDeReservas, TxDeReservas } from "../casos-de-uso/contrato";
import type { ErrorDeReservas } from "../casos-de-uso/errores";
import type { Cargo, Cuenta } from "../persistencia/repositorio-de-cuenta";
import { elRenglonSePuedePasar } from "../casos-de-uso/cuenta-en-tx";
import type { Renglon } from "../persistencia/repositorio-de-precio";
import { DECLARACIONES_DE_CONSULTAS_DE_RESERVAS as D } from "./declaraciones";
import { nombresDeLoCobrado } from "./precio";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

// Serializable (la de fábrica): los cargos, el saldo y las noches sin pasar salen de una sola foto.
const LECTURA = { soloLectura: true } as const;

export type EntradaDeLaCuentaDeLaEstadia = Readonly<{ estadiaId: string }>;
export type CuentaDeLaEstadia = Readonly<{
  /** `null` si todavía no se abrió. */
  cuenta: Cuenta | null;
  cargos: readonly Cargo[];
  /** La suma de los cargos (texto decimal): «saldo hoy». */
  saldo: string;
  /** Las noches pactadas que todavía no se pasaron a la cuenta, con si hoy se pueden pasar. */
  sinPasar: readonly (Renglon & Readonly<{ sePuedePasar: boolean }>)[];
  /** El encabezado: qué habitación, de quién y cuándo. */
  estadia: Readonly<{
    habitacion: string;
    titular: string;
    entrada: string;
    salida: string;
    estado: string;
    parteId: string | null;
  }>;
  /** El nombre de cada producto que figura en los cargos y en las noches sin pasar. */
  productos: readonly Readonly<{ id: string; nombre: string }>[];
  /** Por qué no se podría abrir la cuenta al pasar (la base lo exige, 0255); `null` si ya está abierta o se puede. */
  faltaParaAbrir: "SIN_CLIENTE" | "SIN_DOCUMENTO" | "CLIENTE_INACTIVO" | null;
}>;

async function loQueFaltaParaAbrir(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  parteId: string | null,
): Promise<CuentaDeLaEstadia["faltaParaAbrir"]> {
  if (parteId === null) return "SIN_CLIENTE";
  const parte = await tx.partes.obtener(contexto.empresaId, parteId);
  if (parte === null) return "SIN_CLIENTE";
  if (parte.estado !== "ACTIVA") return "CLIENTE_INACTIVO";
  return parte.documento === null ? "SIN_DOCUMENTO" : null;
}

/** La cuenta de una estadía (guard `folios.ver`; la sucursal en el alcance de quien mira): sus cargos, el saldo y lo que falta pasar. Los importes los suma la base. */
export function crearConsultasDeCuenta(dependencias: DependenciasDeReservas) {
  return {
    cuentaDeLaEstadia: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeLaCuentaDeLaEstadia,
    ): Promise<R<CuentaDeLaEstadia>> => {
      if (typeof entrada.estadiaId !== "string" || !ES_UUID.test(entrada.estadiaId)) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      const hoy = hoyDelPedido(contexto);
      if (!hoy.ok) return hoy;
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<CuentaDeLaEstadia>> => {
          const permiso = await exigirAccion(dependencias.reglas, D.cuentaDeLaEstadia.accion, () =>
            tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const opera = comprobarQueOpera(
            contexto.empresaId,
            await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
          );
          if (!opera.ok) return opera;
          const estadia = await tx.estadias.porId(contexto.empresaId, entrada.estadiaId);
          if (estadia === null) return err("ESTADIA_NO_ENCONTRADA");
          const alcance = exigirSucursal(
            await tx.autorizacion.sucursalesDelActor(contexto),
            aSucursalId(estadia.sucursalId),
          );
          if (!alcance.ok) return alcance;
          const cuenta = await tx.cuentasDeEstadia.principalDe(contexto.empresaId, estadia.id);
          const renglones = await tx.renglonesPactados.vigentes(contexto.empresaId, estadia.id);
          const cargos =
            cuenta === null ? [] : await tx.cuentasDeEstadia.cargos(contexto.empresaId, cuenta.id);
          const sinPasar = renglones
            .filter((r) => r.liquidacionId === null)
            .map((r) => ({ ...r, sePuedePasar: elRenglonSePuedePasar(r, estadia, hoy.valor) }));
          const fila = await tx.estadias.deLaListaPorId(contexto.empresaId, estadia.id);
          if (fila === null) return err("ESTADIA_NO_ENCONTRADA");
          return ok({
            cuenta,
            cargos,
            saldo:
              cuenta === null
                ? "0.00"
                : await tx.cuentasDeEstadia.saldo(contexto.empresaId, cuenta.id),
            sinPasar,
            estadia: {
              habitacion: fila.habitacion,
              titular: fila.titular,
              entrada: fila.entrada,
              salida: fila.salida,
              estado: fila.estado,
              parteId: fila.parteId,
            },
            productos: await nombresDeLoCobrado(tx, contexto, [
              ...sinPasar,
              ...cargos.flatMap((c) =>
                c.productoId === null ? [] : [{ productoId: c.productoId }],
              ),
            ]),
            faltaParaAbrir:
              cuenta === null ? await loQueFaltaParaAbrir(tx, contexto, estadia.parteId) : null,
          });
        },
      );
    },
  };
}
