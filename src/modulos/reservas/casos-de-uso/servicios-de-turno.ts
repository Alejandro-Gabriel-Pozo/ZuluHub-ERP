import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { nombreDeServicioDeTurnoDesdeTexto } from "../../../primitivas/texto/nombre-de-servicio-de-turno";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  duracionDeServicio,
  senaDeServicio,
  type SenaDeServicio,
} from "../dominio/servicios-de-turno";
import type { ServicioDeTurno } from "../persistencia/repositorio-de-servicios";
import { dejarConstancia, ES_UUID, exigirLaSucursal, prepararCaso } from "./comun";
import type { DependenciasDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

type Campos = Readonly<{
  /** El producto del catálogo que se cobra; sin él, el servicio no se cobra por el sistema (DEC-RES-218). */
  productoId?: string | null | undefined;
  nombre: string;
  duracionMinutos: number;
  sena?: SenaDeServicio | undefined;
}>;

function leerCampos(campos: Campos): Resultado<
  Readonly<{
    nombre: string;
    duracionMinutos: number;
    productoId: string | null;
    sena: SenaDeServicio;
  }>,
  "NOMBRE_INVALIDO" | "DURACION_INVALIDA" | "SENA_DE_SERVICIO_INVALIDA" | "IDENTIFICADOR_INVALIDO"
> {
  const nombre = nombreDeServicioDeTurnoDesdeTexto(campos.nombre);
  if (!nombre.ok) return err("NOMBRE_INVALIDO");
  const duracion = duracionDeServicio(campos.duracionMinutos);
  if (!duracion.ok) return duracion;
  const sena = senaDeServicio(campos.sena);
  if (!sena.ok) return sena;
  const productoId =
    campos.productoId === undefined || campos.productoId === null || campos.productoId === ""
      ? null
      : campos.productoId.toLowerCase();
  if (productoId !== null && !ES_UUID.test(productoId)) return err("IDENTIFICADOR_INVALIDO");
  return ok({
    nombre: nombre.valor,
    duracionMinutos: duracion.valor,
    productoId,
    sena: sena.valor,
  });
}

const mismaSena = (a: SenaDeServicio, b: SenaDeServicio): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

const foto = (
  s: Pick<ServicioDeTurno, "nombre" | "duracionMinutos" | "productoId" | "sena" | "activo">,
) => ({
  nombre: s.nombre,
  duracionMinutos: s.duracionMinutos,
  productoId: s.productoId,
  sena: s.sena,
  activo: s.activo,
});

export type EntradaDeCrearServicioDeTurno = Campos &
  Readonly<{
    /** Lo genera la pantalla por intento: es el id del servicio y la clave de idempotencia del alta. */
    id: string;
    sucursalId: string;
  }>;
export type SalidaDeServicioDeTurno = Readonly<{ servicio: ServicioDeTurno; yaEstaba: boolean }>;

/** Dar de alta un servicio (guard `turnos.configurar`). Repetición (`CLAVE_DE_IDEMPOTENCIA`): el mismo pedido devuelve el ya cargado; el mismo id con otro contenido, `CLAVE_REUTILIZADA`. */
export function armarCrearServicioDeTurno(dependencias: DependenciasDeReservas) {
  return async function crearServicioDeTurno(
    contexto: ContextoOperativo,
    entrada: EntradaDeCrearServicioDeTurno,
  ): Promise<R<SalidaDeServicioDeTurno>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.id) || !ES_UUID.test(entrada.sucursalId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const campos = leerCampos(entrada);
    if (!campos.ok) return campos;
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeServicioDeTurno>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "turnos.configurar");
          if (!previo.ok) return previo;
          const alcance = await exigirLaSucursal(tx, contexto, entrada.sucursalId);
          if (!alcance.ok) return alcance;
          const escrito = await tx.serviciosDeTurno.insertar(
            empresaId,
            { id: entrada.id, sucursalId: entrada.sucursalId, ...campos.valor },
            { por: previo.valor.persona, en: contexto.ahora },
          );
          const servicio = await tx.serviciosDeTurno.porId(empresaId, entrada.id);
          // Sin ese id a la vista: chocó el nombre o, si no, el id es de otra empresa.
          if (servicio === null) {
            const repetido = await tx.serviciosDeTurno.existeElNombre(
              empresaId,
              entrada.sucursalId,
              campos.valor.nombre,
            );
            return err(repetido ? "SERVICIO_YA_EXISTE" : "CLAVE_REUTILIZADA");
          }
          if (!escrito) {
            const igual =
              servicio.sucursalId === entrada.sucursalId.toLowerCase() &&
              servicio.nombre === campos.valor.nombre &&
              servicio.duracionMinutos === campos.valor.duracionMinutos &&
              servicio.productoId === campos.valor.productoId &&
              mismaSena(servicio.sena, campos.valor.sena);
            return igual ? ok({ servicio, yaEstaba: true }) : err("CLAVE_REUTILIZADA");
          }
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "SERVICIO_DE_TURNO_CREADO",
            entidad: "servicio_de_turno",
            entidadId: servicio.id,
            despues: { sucursalId: servicio.sucursalId, ...foto(servicio) },
          });
          return ok({ servicio, yaEstaba: false });
        },
      ),
      ["SERVICIO_YA_EXISTE", "SUCURSAL_NO_ENCONTRADA", "PRODUCTO_NO_VENDIBLE"],
    );
  };
}

export type EntradaDeCambiarServicioDeTurno = Campos &
  Readonly<{ servicioId: string; versionEsperada: number; activo: boolean }>;

/** Cambiar, dar de baja o reactivar un servicio (guard `turnos.configurar`). Con la versión esperada; pedir lo que ya tiene no escribe. No mueve los turnos ya dados. */
export function armarCambiarServicioDeTurno(dependencias: DependenciasDeReservas) {
  return async function cambiarServicioDeTurno(
    contexto: ContextoOperativo,
    entrada: EntradaDeCambiarServicioDeTurno,
  ): Promise<R<SalidaDeServicioDeTurno>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.servicioId)) return err("IDENTIFICADOR_INVALIDO");
    const campos = leerCampos(entrada);
    if (!campos.ok) return campos;
    const datos = { ...campos.valor, activo: entrada.activo === true };
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeServicioDeTurno>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "turnos.configurar");
          if (!previo.ok) return previo;
          const antes = await tx.serviciosDeTurno.porId(empresaId, entrada.servicioId);
          if (antes === null) return err("SERVICIO_NO_ENCONTRADO");
          const alcance = await exigirLaSucursal(tx, contexto, antes.sucursalId);
          if (!alcance.ok) return alcance;
          if (
            antes.nombre === datos.nombre &&
            antes.duracionMinutos === datos.duracionMinutos &&
            antes.productoId === datos.productoId &&
            antes.activo === datos.activo &&
            mismaSena(antes.sena, datos.sena)
          ) {
            return ok({ servicio: antes, yaEstaba: true });
          }
          const servicio = await tx.serviciosDeTurno.cambiar(
            empresaId,
            antes.id,
            entrada.versionEsperada,
            datos,
            { por: previo.valor.persona, en: contexto.ahora },
          );
          if (servicio === null) return err("VERSION_DESACTUALIZADA");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "SERVICIO_DE_TURNO_CAMBIADO",
            entidad: "servicio_de_turno",
            entidadId: antes.id,
            antes: foto(antes),
            despues: foto(servicio),
          });
          return ok({ servicio, yaEstaba: false });
        },
      ),
      ["SERVICIO_YA_EXISTE", "PRODUCTO_NO_VENDIBLE"],
    );
  };
}

export type EntradaDeAsignarProfesional = Readonly<{
  servicioId: string;
  recursoId: string;
  orden: number;
  activo: boolean;
}>;
export type SalidaDeAsignarProfesional = Readonly<{ yaEstaba: boolean }>;

/** Decir quién atiende un servicio, en qué orden y si sigue (guard `turnos.configurar`). Es «dejarlo así»: repetirlo no escribe ni audita. Desactivar no toca sus turnos. */
export function armarAsignarProfesionalAlServicio(dependencias: DependenciasDeReservas) {
  return async function asignarProfesionalAlServicio(
    contexto: ContextoOperativo,
    entrada: EntradaDeAsignarProfesional,
  ): Promise<R<SalidaDeAsignarProfesional>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.servicioId) || !ES_UUID.test(entrada.recursoId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    if (!Number.isInteger(entrada.orden) || entrada.orden < 1 || entrada.orden > 10_000) {
      return err("ORDEN_INVALIDO");
    }
    const recursoId = entrada.recursoId.toLowerCase();
    const datos = { orden: entrada.orden, activo: entrada.activo === true };
    return dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeAsignarProfesional>> => {
        const previo = await prepararCaso(tx, contexto, dependencias.reglas, "turnos.configurar");
        if (!previo.ok) return previo;
        const servicio = await tx.serviciosDeTurno.porId(empresaId, entrada.servicioId);
        if (servicio === null) return err("SERVICIO_NO_ENCONTRADO");
        const alcance = await exigirLaSucursal(tx, contexto, servicio.sucursalId);
        if (!alcance.ok) return alcance;
        const recurso = await tx.turnos.recurso(empresaId, recursoId);
        if (
          recurso === null ||
          recurso.clase !== "PROFESIONAL" ||
          recurso.sucursalId !== servicio.sucursalId
        ) {
          return err("RECURSO_NO_ENCONTRADO");
        }
        const antes = (await tx.serviciosDeTurno.profesionales(empresaId, servicio.id)).find(
          (p) => p.recursoId === recursoId,
        );
        if (antes !== undefined && antes.orden === datos.orden && antes.activo === datos.activo) {
          return ok({ yaEstaba: true });
        }
        const firma = { por: previo.valor.persona, en: contexto.ahora };
        // Quien nace desactivado no existe todavía: primero se asigna y después se apaga.
        if (antes === undefined) {
          await tx.serviciosDeTurno.asignar(
            empresaId,
            {
              sucursalId: servicio.sucursalId,
              servicioId: servicio.id,
              recursoId,
              orden: datos.orden,
            },
            firma,
          );
        }
        if (antes !== undefined || !datos.activo) {
          await tx.serviciosDeTurno.cambiarAsignacion(
            empresaId,
            servicio.id,
            recursoId,
            datos,
            firma,
          );
        }
        await dejarConstancia(tx, contexto, previo.valor.persona, {
          accion:
            antes === undefined
              ? "PROFESIONAL_DE_SERVICIO_ASIGNADO"
              : "PROFESIONAL_DE_SERVICIO_CAMBIADO",
          entidad: "profesional_de_servicio",
          entidadId: servicio.id,
          ...(antes === undefined
            ? {}
            : { antes: { recursoId, orden: antes.orden, activo: antes.activo } }),
          despues: { recursoId, ...datos },
        });
        return ok({ yaEstaba: false });
      },
    );
  };
}
