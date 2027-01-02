import { z } from "zod";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { CasosDeUsoDeReservas, ConsultasDeReservas } from "../modulos/reservas/publico";
import { diaCivilEnArgentina } from "../primitivas/tiempo/instante-en-argentina";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { aRespuestaDeExcepcion, type DependenciasDeRespuesta } from "./a-respuesta";
import { entero, identificador, leer, texto } from "./entradas-de-facturacion-lectura";
import {
  accionDeReservas,
  respuestaGenericaDeReservas,
  traducirErrorDeProfesionales,
} from "./errores-de-reservas";
import { conError } from "./reservas-web-listas";

/**
 * La pantalla «Profesionales» de Turnos: lo que lee y lo que guarda. Vive acá, y no en `apps/web`, para probarse con la base real sin levantar Next. El permiso es del caso de uso y de la consulta
 * (`turnos.configurar`); la empresa, la persona y la sucursal las pone el servidor. Del pedido solo se leen las claves declaradas. Chequeo: `test/integracion/turnos-web.test.ts`.
 */

export type DependenciasDeTurnosWeb = Readonly<{
  casosDeUso: () => Pick<CasosDeUsoDeReservas, "crearProfesional" | "cambiarProfesional">;
  consultas: () => Pick<
    ConsultasDeReservas,
    "profesionalesDeLaSucursal" | "usuariosParaProfesional" | "turnosPendientes"
  >;
  respuesta: DependenciasDeRespuesta;
}>;

export type ProfesionalParaLaPantalla = Readonly<{
  id: string;
  nombre: string;
  personaId: string | null;
  bajaDesde: string | null;
  version: number;
  /** Los turnos que le quedan (inicio, cliente y teléfono); `null` si quien mira no puede verlos. */
  pendientes:
    | readonly Readonly<{ inicio: string; dia: string; cliente: string; telefono: string | null }>[]
    | null;
}>;

export type UsuarioParaLaPantalla = Readonly<{
  personaId: string;
  nombre: string | null;
  correo: string | null;
  numero: number | null;
}>;

export type ProfesionalesParaLaPantalla = Readonly<{
  profesionales: readonly ProfesionalParaLaPantalla[];
  usuarios: readonly UsuarioParaLaPantalla[];
}>;

/** Los profesionales de la sucursal (también los de baja), los usuarios para elegir y los turnos que le quedan a cada uno. Es una LECTURA. */
export async function verLosProfesionales(
  d: DependenciasDeTurnosWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Respuesta<ProfesionalesParaLaPantalla>> {
  if (sucursalId === "") return respuestaGenericaDeReservas();
  try {
    const lista = await d.consultas().profesionalesDeLaSucursal(contexto, { sucursalId });
    if (!lista.ok) return conError(lista.error, d);
    const usuarios = await d.consultas().usuariosParaProfesional(contexto);
    if (!usuarios.ok) return conError(usuarios.error, d);
    const profesionales: ProfesionalParaLaPantalla[] = [];
    for (const p of lista.valor) {
      const pendientes = await d.consultas().turnosPendientes(contexto, { recursoId: p.id });
      profesionales.push({
        id: p.id,
        nombre: p.nombre,
        personaId: p.personaId,
        bajaDesde: p.bajaDesde,
        version: p.version,
        pendientes: pendientes.ok
          ? pendientes.valor.map((t) => ({
              inicio: t.inicio.toISOString(),
              dia: diaCivilEnArgentina(t.inicio),
              cliente: t.cliente,
              telefono: t.telefono,
            }))
          : null,
      });
    }
    return {
      ok: true,
      dato: {
        profesionales,
        usuarios: usuarios.valor.map((u) => ({
          personaId: u.personaId,
          nombre: u.nombre,
          correo: u.correo,
          numero: u.numero,
        })),
      },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

const USUARIO = z.union([identificador, z.literal("")]);
const FORMA_DE_CREAR = z.object({
  claveDeCreacion: identificador,
  nombre: texto,
  personaId: USUARIO,
});
const FORMA_DE_CAMBIAR = z.object({
  recursoId: identificador,
  versionEsperada: entero,
  nombre: texto,
  personaId: USUARIO,
  bajaDesde: z.union([z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/), z.literal("")]),
});

const conForma =
  <S extends z.ZodType>(forma: S) =>
  (crudo: unknown): Resultado<z.infer<S>, "ENTRADA_INVALIDA"> => {
    const leido = leer(forma, crudo);
    return leido.ok ? ok(leido.valor) : err("ENTRADA_INVALIDA");
  };

/** Alta de un profesional en la sucursal de trabajo. La clave de creación es su id: repetir devuelve lo ya creado. */
export function crearElProfesional(
  d: DependenciasDeTurnosWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    conForma(FORMA_DE_CREAR),
    (p) =>
      d.casosDeUso().crearProfesional(contexto, {
        id: p.claveDeCreacion,
        sucursalId,
        nombre: p.nombre,
        personaId: p.personaId === "" ? null : p.personaId,
      }),
    (s) => ({ yaEstaba: s.yaEstaba }),
    traducirErrorDeProfesionales,
  );
}

/** Nombre, usuario y baja en un guardado, con la versión que la persona vio. */
export function cambiarElProfesional(
  d: DependenciasDeTurnosWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    conForma(FORMA_DE_CAMBIAR),
    (p) =>
      d.casosDeUso().cambiarProfesional(contexto, {
        recursoId: p.recursoId,
        versionEsperada: p.versionEsperada,
        nombre: p.nombre,
        personaId: p.personaId === "" ? null : p.personaId,
        bajaDesde: p.bajaDesde === "" ? null : p.bajaDesde,
      }),
    (s) => ({ yaEstaba: s.yaEstaba }),
    traducirErrorDeProfesionales,
  );
}
