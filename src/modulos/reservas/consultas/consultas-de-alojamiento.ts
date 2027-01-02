import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { ClienteParecido } from "../../clientes/publico";
import { comprobarQueOpera } from "../../../contexto/estados";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import { fichasParecidasDeConsultaEnTx } from "../casos-de-uso/cliente-de-consulta";
import { ES_UUID } from "../casos-de-uso/comun";
import type { DependenciasDeReservas, TxDeReservas } from "../casos-de-uso/contrato";
import type { ErrorDeReservas } from "../casos-de-uso/errores";
import {
  ESTADOS_DE_CONSULTA,
  type ConsultaDeAlojamiento,
  type EstadoDeConsulta,
} from "../persistencia/repositorio-de-consultas";
import { DECLARACIONES_DE_CONSULTAS_DE_RESERVAS as D } from "./declaraciones";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

const LECTURA = { aislamiento: "read committed", soloLectura: true } as const;

/** SUPUESTO (DEC-RES-225): la bandeja muestra las 200 más nuevas de lo filtrado y dice si quedaron afuera. */
export const TOPE_DE_LA_BANDEJA = 200;

export type Bandeja = Readonly<{
  consultas: readonly ConsultaDeAlojamiento[];
  hayMas: boolean;
}>;

export type EntradaDeLaBandeja = Readonly<{
  sucursalId?: string | undefined;
  estados?: readonly string[] | undefined;
}>;

async function previo(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeReservas,
  accion: (typeof D)["listarConsultas" | "fichasParecidasDeConsulta"]["accion"],
): Promise<R<null>> {
  const permiso = await exigirAccion(dependencias.reglas, accion, () =>
    tx.autorizacion.delActor(contexto),
  );
  if (!permiso.ok) return permiso;
  const opera = comprobarQueOpera(
    contexto.empresaId,
    await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
  );
  return opera.ok ? ok(null) : opera;
}

/** La bandeja y la ficha de las consultas (guard `consultas.ver`; solo las sucursales del alcance). Solo leen. */
export function crearConsultasDeAlojamiento(dependencias: DependenciasDeReservas) {
  return {
    listarConsultas: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeLaBandeja = {},
    ): Promise<R<Bandeja>> => {
      const { sucursalId } = entrada;
      if (sucursalId !== undefined && !ES_UUID.test(sucursalId)) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      const pedidos = entrada.estados ?? ["NUEVA", "EN_SEGUIMIENTO"];
      const estados = pedidos.filter((e): e is EstadoDeConsulta =>
        (ESTADOS_DE_CONSULTA as readonly string[]).includes(e),
      );
      if (estados.length === 0 || estados.length !== pedidos.length) return err("FILTRO_INVALIDO");
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<Bandeja>> => {
          const listo = await previo(tx, contexto, dependencias, D.listarConsultas.accion);
          if (!listo.ok) return listo;
          const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
          let sucursales: readonly string[] | null;
          if (sucursalId !== undefined) {
            const enAlcance = exigirSucursal(alcance, aSucursalId(sucursalId));
            if (!enAlcance.ok) return enAlcance;
            sucursales = [sucursalId];
          } else {
            sucursales = alcance === "TODAS" ? null : alcance.map(String);
          }
          const filas = await tx.consultas.listar(contexto.empresaId, {
            sucursales,
            estados,
            // Una más que el tope: alcanza para saber si hay más, sin contarlas.
            tope: TOPE_DE_LA_BANDEJA + 1,
          });
          return ok({
            consultas: filas.slice(0, TOPE_DE_LA_BANDEJA),
            hayMas: filas.length > TOPE_DE_LA_BANDEJA,
          });
        },
      );
    },
    verConsulta: async (
      contexto: ContextoOperativo,
      entrada: Readonly<{ consultaId: string }>,
    ): Promise<R<ConsultaDeAlojamiento>> => {
      if (!ES_UUID.test(entrada.consultaId)) return err("IDENTIFICADOR_INVALIDO");
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<ConsultaDeAlojamiento>> => {
          const listo = await previo(tx, contexto, dependencias, D.verConsulta.accion);
          if (!listo.ok) return listo;
          const consulta = await tx.consultas.porId(contexto.empresaId, entrada.consultaId);
          if (consulta === null) return err("CONSULTA_NO_ENCONTRADA");
          const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
          const enAlcance = exigirSucursal(alcance, aSucursalId(consulta.sucursalId));
          return enAlcance.ok ? ok(consulta) : enAlcance;
        },
      );
    },
    /** Lo que se avisa antes de pasar la consulta a cliente (guard `consultas.atender` y ver clientes). Solo lee. */
    fichasParecidasDeConsulta: async (
      contexto: ContextoOperativo,
      entrada: Readonly<{ consultaId: string }>,
    ): Promise<R<readonly ClienteParecido[]>> => {
      if (!ES_UUID.test(entrada.consultaId)) return err("IDENTIFICADOR_INVALIDO");
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<readonly ClienteParecido[]>> => {
          const listo = await previo(
            tx,
            contexto,
            dependencias,
            D.fichasParecidasDeConsulta.accion,
          );
          if (!listo.ok) return listo;
          const consulta = await tx.consultas.porId(contexto.empresaId, entrada.consultaId);
          if (consulta === null) return err("CONSULTA_NO_ENCONTRADA");
          const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
          const enAlcance = exigirSucursal(alcance, aSucursalId(consulta.sucursalId));
          if (!enAlcance.ok) return enAlcance;
          if (consulta.parteId !== null) return ok([]);
          return fichasParecidasDeConsultaEnTx(tx, contexto, dependencias.reglas, consulta);
        },
      );
    },
  };
}
