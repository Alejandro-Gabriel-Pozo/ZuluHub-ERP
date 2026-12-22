import type { ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { nombreDeCajaValido, type ErrorDeNombreDeCaja } from "../dominio/configuracion";
import {
  dejarConstancia,
  exigirAlcance,
  prepararCaso,
  repetirSiOtroGano,
  sucursalDeLaEntrada,
} from "./comun";
import type { DependenciasDeCaja } from "./contrato";
import { DECLARACIONES } from "./declaraciones";
import { traducirErrores } from "./traducir";

export type EntradaDeCrearCajaFuerte = Readonly<{ sucursalId: string; nombre: string }>;

export type SalidaDeCrearCajaFuerte = Readonly<{
  cajaFuerteId: string;
  /** `true`: ya había una con ese nombre en la sucursal; no se escribió nada. */
  yaExistia: boolean;
}>;

type ErrorPropio = ErrorDeNombreDeCaja | "SUCURSAL_NO_ENCONTRADA" | "SUCURSAL_INACTIVA";

export type ErrorAlCrearCajaFuerte =
  | ErrorPropio
  | "CAJA_FUERTE_DUPLICADA"
  | MotivoDeRechazo
  | EmpresaNoOpera
  | ErrorDeAlcance
  | ErrorDePersistencia;

const RESTRICCIONES_ADMITIDAS = [
  "NOMBRE_DE_CAJA_INVALIDO",
  "CAJA_FUERTE_DUPLICADA",
  "SUCURSAL_NO_ENCONTRADA",
] as const;

/**
 * Crear una caja fuerte en una sucursal (E1a). Guard (`caja_fuerte.administrar`), la empresa opera, alcance de sucursal y nombre (la misma regla que el de una caja). Con ese nombre (sin distinguir mayúsculas) ya
 * creada: `yaExistia` sin escribir ni auditar (doble clic o reintento). Nace sin saldo inicial: hasta que se arranca no admite traspasos.
 */
export function armarCrearCajaFuerte({ transacciones, reglas }: DependenciasDeCaja) {
  return async function crearCajaFuerte(
    contexto: ContextoOperativo,
    entrada: EntradaDeCrearCajaFuerte,
  ): Promise<Resultado<SalidaDeCrearCajaFuerte, ErrorAlCrearCajaFuerte>> {
    const { empresaId } = contexto;
    const ejecutar = () =>
      transacciones.ejecutar(
        { contexto },
        async (
          tx,
        ): Promise<
          Resultado<
            SalidaDeCrearCajaFuerte,
            ErrorPropio | MotivoDeRechazo | EmpresaNoOpera | ErrorDeAlcance
          >
        > => {
          const previo = await prepararCaso(
            tx,
            contexto,
            reglas,
            DECLARACIONES.crearCajaFuerte.accion,
          );
          if (!previo.ok) return previo;
          const sucursal = sucursalDeLaEntrada(entrada.sucursalId);
          if (!sucursal.ok) return sucursal;
          const alcance = await exigirAlcance(tx, contexto, sucursal.valor);
          if (!alcance.ok) return alcance;
          const nombre = nombreDeCajaValido(entrada.nombre);
          if (!nombre.ok) return nombre;
          const existente = await tx.cajasFuertes.obtenerPorNombre(
            empresaId,
            sucursal.valor,
            nombre.valor,
          );
          if (existente !== null) return ok({ cajaFuerteId: existente.id, yaExistia: true });

          const deLaSucursal = await tx.sucursalBloqueada.obtenerBloqueandoElCierre(
            empresaId,
            sucursal.valor,
          );
          if (deLaSucursal === null) return err("SUCURSAL_NO_ENCONTRADA");
          if (!deLaSucursal.activa) return err("SUCURSAL_INACTIVA");

          const fuerte = await tx.cajasFuertes.crear(empresaId, sucursal.valor, nombre.valor);
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "CAJA_FUERTE_CREADA",
            entidad: "caja_fuerte",
            entidadId: fuerte.id,
            despues: { nombre: fuerte.nombre, sucursalId: fuerte.sucursalId },
          });
          return ok({ cajaFuerteId: fuerte.id, yaExistia: false });
        },
      );
    const resultado = await repetirSiOtroGano(ejecutar, ["caja_fuerte_nombre_uk"]);
    return traducirErrores(resultado, RESTRICCIONES_ADMITIDAS);
  };
}
