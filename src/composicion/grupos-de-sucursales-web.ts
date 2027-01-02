import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type {
  CasosDeUsoDeGrupos,
  ConsultasDeGrupos,
  GrupoVisible,
} from "../modulos/empresas/publico";
import {
  aRespuesta,
  aRespuestaDeExcepcion,
  errDelRechazo,
  type DependenciasDeRespuesta,
} from "./a-respuesta";
import {
  leerElPedidoDeBajaDeGrupo,
  leerElPedidoDeCrearGrupo,
  leerElPedidoDeEditarGrupo,
} from "./entradas-de-grupos";
import { accionDeReservasDeLaEmpresa, traducirErrorDeReservas } from "./errores-de-reservas";
import type { SucursalesParaVinculos } from "./vinculos-de-tarifas-web";

/**
 * La pantalla «Grupos de sucursales» (DEC-CAT-100): la lista con los nombres de las sucursales que la persona ve, el alta, la edición y la baja. El permiso y el alcance los decide
 * cada caso de uso; un grupo es de la empresa, no de la sucursal de trabajo.
 */
export type DependenciasDeGruposWeb = Readonly<{
  casosDeUso: () => CasosDeUsoDeGrupos;
  consultas: () => ConsultasDeGrupos;
  sucursales: () => SucursalesParaVinculos;
  respuesta: DependenciasDeRespuesta;
}>;

export type GrupoParaLaPantalla = Readonly<{
  id: string;
  nombre: string;
  version: number;
  sucursales: readonly Readonly<{ id: string; nombre: string; activa: boolean }>[];
  fueraDeAlcance: number;
}>;

export type GruposParaLaPantalla = Readonly<{
  grupos: readonly GrupoParaLaPantalla[];
  /** Las sucursales abiertas que se pueden elegir. */
  elegibles: readonly Readonly<{ id: string; nombre: string }>[];
}>;

const traducir = (error: unknown): unknown => {
  const codigos: Readonly<Record<string, string>> = {
    GRUPO_DUPLICADO: "RESERVAS_GRUPO_YA_EXISTE",
    VERSION_DESACTUALIZADA: "RESERVAS_GRUPO_CAMBIO",
    GRUPO_NO_ENCONTRADO: "RESERVAS_GRUPO_CAMBIO",
    NOMBRE_DE_GRUPO_INVALIDO: "RESERVAS_GRUPO_NOMBRE",
    SUCURSALES_DE_GRUPO_INVALIDAS: "RESERVAS_GRUPO_MINIMO",
    DEMASIADAS_SUCURSALES_EN_GRUPO: "RESERVAS_GRUPO_MAXIMO",
  };
  return typeof error === "string" && Object.hasOwn(codigos, error)
    ? { codigo: codigos[error] }
    : traducirErrorDeReservas(error);
};

/**
 * Lo que se dice según lo que se mandó: un nombre en blanco no es «inválido», falta; y si una sucursal marcada se cerró mientras se elegía, se dice cuál (`cerrada`).
 */
const traducirCon =
  (nombre: string, cerrada: () => string | null) =>
  (error: unknown): unknown => {
    if (error === "NOMBRE_DE_GRUPO_INVALIDO" && nombre.trim() === "") {
      return { codigo: "RESERVAS_GRUPO_FALTA_NOMBRE" };
    }
    const sucursal = error === "SUCURSAL_DE_GRUPO_CERRADA" ? cerrada() : null;
    return sucursal === null
      ? traducir(error)
      : { codigo: "RESERVAS_GRUPO_SUCURSAL_CERRADA", parametros: { sucursal } };
  };

/** Los nombres de las marcadas que ya no están abiertas; `null` si no hay ninguna (o no se pudo leer: sale el genérico). */
async function lasCerradas(
  d: DependenciasDeGruposWeb,
  contexto: ContextoOperativo,
  marcadas: readonly string[],
): Promise<string | null> {
  const elegibles = await d.sucursales().sucursalesElegibles(contexto);
  if (!elegibles.ok) return null;
  const nombres = elegibles.valor
    .filter((s) => !s.activa && marcadas.includes(String(s.id)))
    .map((s) => s.nombre);
  return nombres.length === 0 ? null : nombres.join(", ");
}

export async function verLosGrupos(
  d: DependenciasDeGruposWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<GruposParaLaPantalla>> {
  try {
    const rechazar = (error: unknown) =>
      aRespuesta(
        errDelRechazo(d.respuesta, "reservas", error, traducirErrorDeReservas),
        d.respuesta,
        (nunca: never) => nunca,
      );
    const grupos = await d.consultas().listarGruposDeSucursales(contexto);
    if (!grupos.ok) return rechazar(grupos.error);
    const elegibles = await d.sucursales().sucursalesElegibles(contexto);
    if (!elegibles.ok) return rechazar(elegibles.error);
    const porId = new Map(elegibles.valor.map((s) => [String(s.id), s]));
    const aPantalla = (g: GrupoVisible): GrupoParaLaPantalla => ({
      id: g.id,
      nombre: g.nombre,
      version: g.version,
      sucursales: g.sucursalIds
        .map((id) => ({
          id,
          // Toda sucursal del grupo es de la empresa: la que no está entre las elegibles está cerrada.
          nombre: porId.get(id)?.nombre ?? "",
          activa: porId.get(id)?.activa === true,
        }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
      fueraDeAlcance: g.fueraDeAlcance,
    });
    return {
      ok: true,
      dato: {
        grupos: grupos.valor.map(aPantalla),
        elegibles: elegibles.valor
          .filter((s) => s.activa)
          .map((s) => ({ id: String(s.id), nombre: s.nombre })),
      },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

export function crearElGrupo(
  d: DependenciasDeGruposWeb,
  contexto: ContextoOperativo,
  crudo: Readonly<{ claveDeCreacion: string; nombre: string; sucursales: unknown }>,
): Promise<Respuesta<Readonly<{ yaExistia: boolean }>>> {
  let cerrada: string | null = null;
  return accionDeReservasDeLaEmpresa(
    d.respuesta,
    crudo,
    leerElPedidoDeCrearGrupo,
    async (p) => {
      const r = await d.casosDeUso().crearGrupoDeSucursales(contexto, {
        grupoId: p.claveDeCreacion,
        nombre: p.nombre,
        sucursalIds: p.sucursales,
      });
      if (!r.ok && r.error === "SUCURSAL_DE_GRUPO_CERRADA") {
        cerrada = await lasCerradas(d, contexto, p.sucursales);
      }
      return r;
    },
    (s) => ({ yaExistia: s.yaExistia }),
    traducirCon(crudo.nombre, () => cerrada),
  );
}

export function editarElGrupo(
  d: DependenciasDeGruposWeb,
  contexto: ContextoOperativo,
  crudo: Readonly<{
    grupoId: string;
    versionEsperada: number;
    nombre: string;
    sucursales: unknown;
  }>,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  let cerrada: string | null = null;
  return accionDeReservasDeLaEmpresa(
    d.respuesta,
    crudo,
    leerElPedidoDeEditarGrupo,
    async (p) => {
      const r = await d.casosDeUso().editarGrupoDeSucursales(contexto, {
        grupoId: p.grupoId,
        versionEsperada: p.versionEsperada,
        nombre: p.nombre,
        sucursalIds: p.sucursales,
      });
      if (!r.ok && r.error === "SUCURSAL_DE_GRUPO_CERRADA") {
        cerrada = await lasCerradas(d, contexto, p.sucursales);
      }
      return r;
    },
    (s) => ({ yaEstaba: s.yaEstaba }),
    traducirCon(crudo.nombre, () => cerrada),
  );
}

export function darDeBajaElGrupo(
  d: DependenciasDeGruposWeb,
  contexto: ContextoOperativo,
  crudo: Readonly<{ grupoId: string; versionEsperada: number }>,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  return accionDeReservasDeLaEmpresa(
    d.respuesta,
    crudo,
    leerElPedidoDeBajaDeGrupo,
    (p) => d.casosDeUso().darDeBajaGrupoDeSucursales(contexto, p),
    (s) => ({ yaEstaba: s.yaEstaba }),
    traducir,
  );
}
