import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ClaveAccion } from "../../../capacidades/modulos/catalogo";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera } from "../../../contexto/estados";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import { ES_UUID } from "../casos-de-uso/comun";
import { renglonesDeLaTarifa } from "../casos-de-uso/precio-en-tx";
import { productoDeLaCortesia } from "../casos-de-uso/producto-de-la-cortesia";
import { estaAbierta } from "../dominio/estadias";
import { nochesSinPrecio, sinNochesEnCero, sumaDeImportes } from "../dominio/precio-pactado";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import type { DependenciasDeReservas, TxDeReservas } from "../casos-de-uso/contrato";
import type { ErrorDeReservas } from "../casos-de-uso/errores";
import type { Renglon } from "../persistencia/repositorio-de-precio";
import { DECLARACIONES_DE_CONSULTAS_DE_RESERVAS as D } from "./declaraciones";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

// Serializable (la de fábrica): los renglones y su suma salen de una sola foto.
const LECTURA = { soloLectura: true } as const;

/** Los nombres de lo que figura en los renglones, sin repetir. Uno que no está en la empresa es un estado imposible (clave foránea compuesta): no se inventa un nombre. */
async function nombresDeLoCobrado(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  renglones: readonly Renglon[],
): Promise<PrecioDeLaEstadia["productos"]> {
  const salida: { id: string; nombre: string }[] = [];
  for (const id of new Set(renglones.map((r) => r.productoId))) {
    const producto = await tx.productos.obtener(contexto.empresaId, id);
    if (producto === null) throw new Error("un renglón apunta a un producto que no se puede leer");
    salida.push({ id, nombre: producto.nombre });
  }
  return salida;
}

export type EntradaDelPrecioDeLaEstadia = Readonly<{ estadiaId: string }>;
export type PrecioDeLaEstadia = Readonly<{
  /** Los renglones vigentes, por noche. */
  renglones: readonly Renglon[];
  /** El nombre de cada producto que figura en esos renglones, y ningún otro (DEC-RES-081): se ve con `estadias.ver`, sin `productos.ver` ni el módulo Catálogo. */
  productos: readonly Readonly<{ id: string; nombre: string }>[];
  /** La suma de los renglones (texto decimal); sin renglones, el importe suelto de la estadía; `null` si no hay ninguno. */
  total: string | null;
  /** La suma de cada noche (texto decimal) y las noches sin precio en `null`; vacío si la estadía tiene un importe suelto, que no es por noche. */
  noches: readonly Readonly<{ noche: string; total: string | null; regalable: boolean }>[];
}>;

/** Lo que daría cada tarifa en las noches que todavía no tienen precio, con la MISMA cuenta que después las pacta. */
export type OpcionDeTarifa = Readonly<{
  tarifaId: string;
  nombre: string;
  /** Solo las noches que la tarifa cobra (una que da cero queda sin precio, DEC-RES-090). */
  noches: readonly Readonly<{ noche: string; total: string }>[];
  total: string;
}>;
export type OpcionesDePrecio = Readonly<{
  /** Vacío sin `estadias.pactar_precio` o `tarifas.ver`, o si ninguna tarifa activa de la sucursal cotiza esta estadía. */
  tarifas: readonly OpcionDeTarifa[];
  /** Si hay de dónde tomar el concepto de un precio escrito a mano. */
  hayConcepto: boolean;
}>;

/** Las tarifas activas de la sucursal cotizadas sobre las noches `libres`; la que no tiene valor o no es para ese tipo de habitación no se ofrece. */
async function tarifasQueSirven(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  reglas: DependenciasDeReservas["reglas"],
  estadia: Estadia,
  libres: ReadonlySet<string>,
): Promise<R<readonly OpcionDeTarifa[]>> {
  const tarifas = await tx.tarifas.listarTarifas(contexto.empresaId, [estadia.sucursalId]);
  const salida: OpcionDeTarifa[] = [];
  const activas = tarifas
    .filter((t) => t.estado === "ACTIVA")
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  for (const tarifa of activas) {
    const hecho = await renglonesDeLaTarifa(tx, contexto, reglas, estadia, tarifa.id, libres);
    if (!hecho.ok) {
      if (hecho.error === "SIN_VALOR" || hecho.error === "TIPO_NO_ENCONTRADO") continue;
      return hecho;
    }
    const renglones = sinNochesEnCero(hecho.valor);
    if (renglones.length === 0) continue;
    const noches = [...new Set(renglones.map((r) => r.noche))].sort();
    salida.push({
      tarifaId: tarifa.id,
      nombre: tarifa.nombre,
      noches: noches.map((noche) => ({
        noche,
        total: sumaDeImportes(renglones.filter((r) => r.noche === noche).map((r) => r.importe)),
      })),
      total: sumaDeImportes(renglones.map((r) => r.importe)),
    });
  }
  return ok(salida);
}

export type EntradaDeCortesias = Readonly<{
  /** Solo las de esa sucursal (tiene que estar en el alcance); sin dato, todas las del alcance. */
  sucursalId?: string | undefined;
  /** Jornadas `AAAA-MM-DD`, las dos incluidas. */
  desde: string;
  hasta: string;
}>;
export type CortesiasDeUnaPersonaEnUnDia = Readonly<{
  dia: string;
  personaId: string;
  /** Cuántas noches sin cargo dio. */
  noches: number;
}>;

/** El precio pactado de una estadía (guard `estadias.ver`; la sucursal de la estadía en el alcance de quien mira). El total lo suma la base. */
export function crearConsultasDePrecio(dependencias: DependenciasDeReservas) {
  /** La estadía que la persona puede mirar: con la acción pedida, la empresa operando y la sucursal en su alcance. */
  const estadiaVisible = async (
    tx: TxDeReservas,
    contexto: ContextoOperativo,
    accion: ClaveAccion,
    entrada: EntradaDelPrecioDeLaEstadia,
  ): Promise<R<Estadia>> => {
    const permiso = await exigirAccion(dependencias.reglas, accion, () =>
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
    return alcance.ok ? ok(estadia) : alcance;
  };
  return {
    /**
     * Las noches sin cargo por persona y por jornada (guard `estadias.dar_cortesia`; solo las sucursales del alcance de quien mira). Cuenta las otorgadas, sigan o no vigentes. Solo lee.
     */
    cortesiasPorUsuarioYDia: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeCortesias,
    ): Promise<R<readonly CortesiasDeUnaPersonaEnUnDia[]>> => {
      const { sucursalId } = entrada;
      if (
        sucursalId !== undefined &&
        (typeof sucursalId !== "string" || !ES_UUID.test(sucursalId))
      ) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      const fecha = (v: unknown) => (typeof v === "string" ? fechaCivilDesdeTexto(v) : null);
      const desde = fecha(entrada.desde);
      const hasta = fecha(entrada.hasta);
      if (desde === null || !desde.ok || hasta === null || !hasta.ok) return err("FILTRO_INVALIDO");
      if (desde.valor > hasta.valor) return err("FILTRO_INVALIDO");
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<readonly CortesiasDeUnaPersonaEnUnDia[]>> => {
          const permiso = await exigirAccion(
            dependencias.reglas,
            D.cortesiasPorUsuarioYDia.accion,
            () => tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const opera = comprobarQueOpera(
            contexto.empresaId,
            await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
          );
          if (!opera.ok) return opera;
          const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
          let sucursales: readonly string[] | null;
          if (sucursalId !== undefined) {
            const enAlcance = exigirSucursal(alcance, aSucursalId(sucursalId));
            if (!enAlcance.ok) return enAlcance;
            sucursales = [sucursalId];
          } else {
            sucursales = alcance === "TODAS" ? null : alcance.map(String);
          }
          const filas = await tx.renglonesPactados.cortesias(
            contexto.empresaId,
            sucursales,
            desde.valor,
            hasta.valor,
          );
          const cuenta = new Map<string, CortesiasDeUnaPersonaEnUnDia>();
          // Llega una fila por concepto: una noche con dos conceptos regalados es UNA noche.
          const noches = new Map(
            filas.map((f) => [`${f.dia}|${f.personaId}|${f.estadiaId}|${f.noche}`, f]),
          );
          for (const { dia, personaId } of noches.values()) {
            const clave = `${dia}|${personaId}`;
            cuenta.set(clave, { dia, personaId, noches: (cuenta.get(clave)?.noches ?? 0) + 1 });
          }
          return ok(
            [...cuenta.values()].sort(
              (a, b) => a.dia.localeCompare(b.dia) || a.personaId.localeCompare(b.personaId),
            ),
          );
        },
      );
    },
    /**
     * Con qué se le puede poner precio a las noches que no lo tienen (guard `estadias.ver`; las tarifas, además, `estadias.pactar_precio` y `tarifas.ver`). No escribe.
     */
    opcionesDePrecio: async (
      contexto: ContextoOperativo,
      entrada: EntradaDelPrecioDeLaEstadia,
    ): Promise<R<OpcionesDePrecio>> => {
      if (typeof entrada.estadiaId !== "string" || !ES_UUID.test(entrada.estadiaId)) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<OpcionesDePrecio>> => {
          const estadia = await estadiaVisible(tx, contexto, D.opcionesDePrecio.accion, entrada);
          if (!estadia.ok) return estadia;
          const vigentes = await tx.renglonesPactados.vigentes(
            contexto.empresaId,
            estadia.valor.id,
          );
          const libres = new Set<string>(
            nochesSinPrecio(
              estadia.valor.entrada as FechaCivil,
              estadia.valor.salida as FechaCivil,
              vigentes.map((r) => r.noche),
            ),
          );
          if (libres.size === 0 || !estaAbierta(estadia.valor.estado)) {
            return ok({ tarifas: [], hayConcepto: false });
          }
          const puede = async (accion: ClaveAccion) =>
            (
              await exigirAccion(dependencias.reglas, accion, () =>
                tx.autorizacion.delActor(contexto),
              )
            ).ok;
          const conTarifa = (await puede("estadias.pactar_precio")) && (await puede("tarifas.ver"));
          const tarifas = conTarifa
            ? await tarifasQueSirven(tx, contexto, dependencias.reglas, estadia.valor, libres)
            : ok([]);
          if (!tarifas.ok) return tarifas;
          const concepto = await productoDeLaCortesia(tx, contexto, estadia.valor, vigentes);
          return ok({ tarifas: tarifas.valor, hayConcepto: concepto !== null });
        },
      );
    },
    precioDeLaEstadia: async (
      contexto: ContextoOperativo,
      entrada: EntradaDelPrecioDeLaEstadia,
    ): Promise<R<PrecioDeLaEstadia>> => {
      if (typeof entrada.estadiaId !== "string" || !ES_UUID.test(entrada.estadiaId)) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<PrecioDeLaEstadia>> => {
          const hallada = await estadiaVisible(tx, contexto, D.precioDeLaEstadia.accion, entrada);
          if (!hallada.ok) return hallada;
          const estadia = hallada.valor;
          const renglones = await tx.renglonesPactados.vigentes(contexto.empresaId, estadia.id);
          const total = await tx.renglonesPactados.total(contexto.empresaId, estadia.id);
          const suelto = renglones.length === 0 && estadia.importePactado !== null;
          return ok({
            renglones,
            productos: await nombresDeLoCobrado(tx, contexto, renglones),
            total: total ?? estadia.importePactado,
            noches: suelto
              ? []
              : await tx.renglonesPactados.totalPorNoche(contexto.empresaId, estadia),
          });
        },
      );
    },
  };
}
