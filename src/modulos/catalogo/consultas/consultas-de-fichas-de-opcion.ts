import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type {
  DependenciasDeConsultasDeCatalogo,
  TxDeConsultasDeCatalogo,
} from "../casos-de-uso/contrato";
import type { ErrorDeCatalogo } from "../casos-de-uso/errores";
import type { FichaConUso } from "../persistencia/repositorio-de-fichas-de-opcion";
import { FORMA_DE_UUID } from "../persistencia/filas";
import type {
  FichaParaEditar,
  GrupoParaEditar,
  OpcionesParaLaPantalla,
} from "./opciones-para-la-pantalla-contrato";
import { DECLARACIONES_DE_CONSULTAS } from "./declaraciones";

type R<S> = Resultado<S, ErrorDeCatalogo>;

/** Una opción del producto con su ficha (si la tiene) y si LLEVA RECETA: la versión vigente de la opción tiene líneas de consumo. Derivado: no se guarda ni se muestra al cliente. */
export type FichaDeUnaOpcion = Readonly<{
  opcionId: string;
  fichaId: string | null;
  descripcion: string | null;
  fichaActiva: boolean | null;
  llevaReceta: boolean;
}>;

/**
 * Las consultas de las fichas de opción (0126), de solo lectura: cada una pide `productos.ver` (los tres roles; quien opera las ve y no las cambia). Todo filtra por la empresa
 * del contexto: una ficha o un producto de otra empresa responde igual que uno que no existe.
 */
export function crearConsultasDeFichasDeOpcion(d: DependenciasDeConsultasDeCatalogo) {
  const leer = <S>(
    contexto: ContextoOperativo,
    accion: "productos.ver",
    trabajo: (tx: TxDeConsultasDeCatalogo) => Promise<R<S>>,
  ): Promise<R<S>> =>
    d.transacciones.ejecutar(
      { contexto, aislamiento: "read committed", soloLectura: true },
      async (tx): Promise<R<S>> => {
        const permiso = await exigirAccion(d.reglas, accion, () =>
          tx.autorizacion.delActor(contexto),
        );
        if (!permiso.ok) return permiso;
        return trabajo(tx);
      },
    );

  return {
    /** Todas las fichas de la empresa (activas o no), por grupo y nombre, con cuántas opciones las usan. */
    listarFichasDeOpcion: (contexto: ContextoOperativo): Promise<R<readonly FichaConUso[]>> =>
      leer(contexto, DECLARACIONES_DE_CONSULTAS.listarFichasDeOpcion.accion, async (tx) =>
        ok(await tx.fichasDeOpcion.todas(contexto.empresaId)),
      ),

    /** Por cada opción del producto, su ficha y si lleva receta. `PRODUCTO_NO_ENCONTRADO` si no es de la empresa. */
    fichasDeLasOpcionesDelProducto: (
      contexto: ContextoOperativo,
      entrada: Readonly<{ productoId: string }>,
    ): Promise<R<readonly FichaDeUnaOpcion[]>> =>
      leer(
        contexto,
        DECLARACIONES_DE_CONSULTAS.fichasDeLasOpcionesDelProducto.accion,
        async (tx) => {
          if (!FORMA_DE_UUID.test(entrada.productoId)) return err("PRODUCTO_NO_ENCONTRADO");
          const producto = await tx.productos.obtener(contexto.empresaId, entrada.productoId);
          if (producto === null) return err("PRODUCTO_NO_ENCONTRADO");
          const grupos = await tx.opciones.gruposDelProducto(contexto.empresaId, producto.id);
          const versiones = new Map(
            grupos.flatMap((g) => g.opciones.map((o) => [o.id as string, o.versionId] as const)),
          );
          const consumo = await tx.opciones.consumoDeVersiones(contexto.empresaId, [
            ...versiones.values(),
          ]);
          const vinculos = await tx.fichasDeOpcion.vinculosDelProducto(
            contexto.empresaId,
            producto.id,
          );
          return ok(
            vinculos.map((v) => {
              const versionId = versiones.get(v.opcionId);
              return {
                opcionId: v.opcionId,
                fichaId: v.ficha === null ? null : v.ficha.id,
                descripcion: v.ficha === null ? null : v.ficha.descripcion,
                fichaActiva: v.ficha === null ? null : v.ficha.activa,
                llevaReceta: versionId !== undefined && (consumo.get(versionId)?.length ?? 0) > 0,
              };
            }),
          );
        },
      ),

    /**
     * La solapa «Opciones» del producto lista para dibujar (contrato: `opciones-para-la-pantalla-contrato.ts`): los grupos con sus opciones, la marca de la guía, si cada opción LLEVA RECETA
     * y su ficha compartida con cuántas opciones la usan (`usos`). Una opción SIN vínculo cuyo grupo y nombre ya tienen ficha en la empresa trae esa ficha (con su versión y `usos` contando
     * esta opción): al guardar, «Guardar» la une. `PRODUCTO_NO_ENCONTRADO` si no es de la empresa.
     */
    opcionesParaLaPantalla: (
      contexto: ContextoOperativo,
      entrada: Readonly<{ productoId: string }>,
    ): Promise<R<OpcionesParaLaPantalla>> =>
      leer(contexto, DECLARACIONES_DE_CONSULTAS.opcionesParaLaPantalla.accion, async (tx) => {
        const { empresaId } = contexto;
        if (!FORMA_DE_UUID.test(entrada.productoId)) return err("PRODUCTO_NO_ENCONTRADO");
        const producto = await tx.productos.obtener(empresaId, entrada.productoId);
        if (producto === null) return err("PRODUCTO_NO_ENCONTRADO");
        const grupos = await tx.opciones.gruposDelProducto(empresaId, producto.id);
        const versiones = grupos.flatMap((g) => g.opciones.map((o) => o.versionId));
        const consumo = await tx.opciones.consumoDeVersiones(empresaId, versiones);
        const vinculos = new Map(
          (await tx.fichasDeOpcion.vinculosDelProducto(empresaId, producto.id)).map(
            (v) => [v.opcionId, v.ficha] as const,
          ),
        );
        const fichas = await tx.fichasDeOpcion.todas(empresaId);
        const usosDe = new Map(fichas.map((f) => [f.ficha.id, f.opcionesVinculadas] as const));
        const porClave = new Map(
          fichas.map((f) => [`${f.ficha.grupoClave}\u0000${f.ficha.nombreClave}`, f] as const),
        );
        const armada: GrupoParaEditar[] = [];
        for (const g of grupos) {
          const opciones = [];
          for (const o of g.opciones) {
            let ficha: FichaParaEditar | null = null;
            const vinculada = vinculos.get(o.id) ?? null;
            if (vinculada !== null) {
              ficha = {
                id: vinculada.id,
                descripcion: vinculada.descripcion,
                activa: vinculada.activa,
                version: vinculada.version,
                usos: usosDe.get(vinculada.id) ?? 1,
              };
            } else if (g.grupo.clase !== "VARIANTE") {
              // Sin vínculo: ¿ya hay una ficha para este grupo y nombre? (las claves son las de la opción y su grupo, no las que se lean del nombre de hoy.)
              const clave = await tx.fichasDeOpcion.opcionParaVincular(
                empresaId,
                producto.id,
                o.id,
              );
              const hallada =
                clave === null
                  ? undefined
                  : porClave.get(`${clave.grupoClave}\u0000${clave.nombreClave}`);
              if (hallada !== undefined) {
                ficha = {
                  id: hallada.ficha.id,
                  descripcion: hallada.ficha.descripcion,
                  activa: hallada.ficha.activa,
                  version: hallada.ficha.version,
                  usos: hallada.opcionesVinculadas + 1,
                };
              }
            }
            opciones.push({
              id: o.id,
              nombre: o.nombre,
              recargo: o.recargo,
              factorDeTamano: o.factorDeTamano,
              orden: o.orden,
              activa: o.activa,
              llevaReceta: (consumo.get(o.versionId)?.length ?? 0) > 0,
              ficha,
            });
          }
          armada.push({
            id: g.grupo.id,
            clase: g.grupo.clase,
            esTamano: g.grupo.esTamano,
            nombre: g.grupo.nombre,
            esObligatorio: g.grupo.esObligatorio,
            admiteVarias: g.grupo.admiteVarias,
            seMuestraEnCarta: g.grupo.seMuestraEnCarta,
            apareceEnLaGuia: g.grupo.clase !== "VARIANTE" && g.grupo.apareceEnLaGuia === true,
            orden: g.grupo.orden,
            activo: g.grupo.activo,
            opciones,
          });
        }
        return ok({
          productoId: producto.id,
          versionDeOpciones: producto.versionDeOpciones,
          grupos: armada,
        });
      }),
  };
}
