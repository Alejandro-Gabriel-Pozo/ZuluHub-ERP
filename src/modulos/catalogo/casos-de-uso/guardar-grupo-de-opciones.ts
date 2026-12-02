import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { nombreDeEleccionDesdeTexto } from "../../../primitivas/texto/nombre-de-eleccion";
import type { GrupoConOpciones } from "../dominio/cotizar";
import { validarDescripcionDeOpcion } from "../dominio/ficha-de-opcion";
import { validarMarcaDeGuia } from "../dominio/grupo-en-la-guia";
import { esUuid } from "../dominio/identificadores";
import type { GrupoPedido } from "../dominio/opciones";
import { autorizar, exigirAlcanceTotal, traducir } from "./comun";
import type { DependenciasDeCatalogo, TxDeCatalogo } from "./contrato";
import { editarOpcionesEnTx } from "./editar-opciones";
import type { ErrorDeCatalogo } from "./errores";
import type {
  EntradaDeGuardarGrupoDeOpciones,
  ErrorDeGuardarGrupoDeOpciones,
  OpcionAGuardar,
  SalidaDeGuardarGrupoDeOpciones,
} from "./guardar-grupo-de-opciones-contrato";

type R<S> = Resultado<S, ErrorDeCatalogo>;

const aPedido = (g: GrupoConOpciones): GrupoPedido => ({
  id: g.grupo.id,
  clase: g.grupo.clase,
  nombre: g.grupo.nombre,
  esTamano: g.grupo.esTamano,
  esObligatorio: g.grupo.esObligatorio,
  admiteVarias: g.grupo.admiteVarias,
  seMuestraEnCarta: g.grupo.seMuestraEnCarta,
  orden: g.grupo.orden,
  activo: g.grupo.activo,
  opciones: g.opciones.map((o) => ({
    id: o.id,
    nombre: o.nombre,
    recargo: o.recargo,
    orden: o.orden,
    activa: o.activa,
    factorDeTamano: o.factorDeTamano,
  })),
});

/** La forma del pedido (ids, tipos, filas repetidas): lo que no se puede ni intentar. */
function formaInvalida(entrada: EntradaDeGuardarGrupoDeOpciones): boolean {
  if (!esUuid(entrada.productoId) || !esUuid(entrada.grupoId)) return true;
  if (!Number.isInteger(entrada.versionDeOpcionesEsperada) || entrada.versionDeOpcionesEsperada < 0)
    return true;
  if (
    typeof entrada.esObligatorio !== "boolean" ||
    typeof entrada.admiteVarias !== "boolean" ||
    typeof entrada.seMuestraEnCarta !== "boolean" ||
    typeof entrada.apareceEnLaGuia !== "boolean"
  )
    return true;
  // Quien llama es la pantalla: lo que no es una lista no se recorre.
  const opciones: readonly OpcionAGuardar[] = Array.isArray(entrada.opciones)
    ? entrada.opciones
    : [];
  if (opciones !== entrada.opciones) return true;
  const ids = new Set<string>();
  const claves = new Set<string>();
  for (const o of opciones) {
    if (
      !esUuid(o.id) ||
      typeof o.clave !== "string" ||
      o.clave === "" ||
      typeof o.activa !== "boolean"
    )
      return true;
    if (ids.has(o.id) || claves.has(o.clave)) return true;
    ids.add(o.id);
    claves.add(o.clave);
  }
  return false;
}

/**
 * «Guardar» del grupo de opciones del administrador (contrato: `guardar-grupo-de-opciones-contrato.ts`; dueño, 02/12/2026): las opciones del grupo, la marca «aparece en la guía» y la
 * descripción compartida de cada opción, en UNA transacción, todo o nada. Reusa `editarOpcionesEnTx` para el grupo y sus opciones (sus reglas, su idempotencia y su versión no se
 * repiten acá). Candado: `versionDeOpcionesEsperada` contra la versión del producto tomado `FOR UPDATE`; si cambió y el pedido cambia algo, `OPCIONES_DESACTUALIZADAS` y la transacción
 * se revierte entera. Cada ficha con `fichaVersion` se compara con la que la pantalla leyó (`VERSION_DESACTUALIZADA`). Repetir el mismo pedido no escribe ni audita (`yaEstaba`).
 */
export function armarGuardarGrupoDeOpciones(dependencias: DependenciasDeCatalogo) {
  return async function guardarGrupoDeOpciones(
    contexto: ContextoOperativo,
    entrada: EntradaDeGuardarGrupoDeOpciones,
  ): Promise<Resultado<SalidaDeGuardarGrupoDeOpciones, ErrorDeGuardarGrupoDeOpciones>> {
    const { empresaId } = contexto;
    let filaConError: string | undefined;
    const resultado = await dependencias.transacciones.ejecutar(
      { contexto },
      async (tx: TxDeCatalogo): Promise<R<SalidaDeGuardarGrupoDeOpciones>> => {
        filaConError = undefined;
        const fallaEn = (clave: string, codigo: ErrorDeCatalogo): R<never> => {
          filaConError = clave;
          return err(codigo);
        };
        const permiso = await autorizar(tx, contexto, dependencias.reglas, ["opciones.editar"]);
        if (!permiso.ok) return permiso;
        const alcance = await exigirAlcanceTotal(tx, contexto);
        if (!alcance.ok) return alcance;
        if (formaInvalida(entrada)) return err("IDENTIFICADOR_INVALIDO");

        const producto = await tx.productos.bloquear(empresaId, entrada.productoId);
        if (producto === null) return err("PRODUCTO_NO_ENCONTRADO");
        const actuales = await tx.opciones.gruposDelProducto(empresaId, producto.id);
        const existente = actuales.find((g) => g.grupo.id === entrada.grupoId);
        if (
          entrada.clase !== undefined &&
          entrada.clase !== "INCLUIDA" &&
          entrada.clase !== "ADICIONAL"
        )
          return err("CLASE_DE_GRUPO_INVALIDA");
        if (existente === undefined && entrada.clase === undefined)
          return err("GRUPO_NO_ENCONTRADO");
        if (
          existente !== undefined &&
          entrada.clase !== undefined &&
          entrada.clase !== existente.grupo.clase
        )
          return err("CLASE_DE_GRUPO_INVALIDA");
        const esTamano = existente !== undefined && existente.grupo.clase === "VARIANTE";
        if (esTamano) {
          if (entrada.apareceEnLaGuia) return err("GRUPO_DE_TAMANO_NO_VA_A_LA_GUIA");
          const conTexto = entrada.opciones.find((o) => (o.descripcion ?? "").trim() !== "");
          if (conTexto !== undefined)
            return fallaEn(conTexto.clave, "DESCRIPCION_EN_GRUPO_DE_TAMANO");
        }

        // 1. El grupo y sus opciones: el conjunto final del producto, con este grupo reemplazado (o agregado, si es un alta) y los demás tal cual están.
        const guardadas = new Map(
          (existente?.opciones ?? []).map((o) => [o.id as string, o] as const),
        );
        const opcionesPedidas = entrada.opciones.map((o, i) => ({
          id: o.id,
          nombre: o.nombre,
          recargo: o.recargo,
          orden: i,
          activa: o.activa,
          factorDeTamano: guardadas.get(o.id)?.factorDeTamano,
        }));
        const pedidoDelGrupo: GrupoPedido =
          existente === undefined
            ? {
                id: entrada.grupoId,
                // `clase` está definida: sin ella y sin grupo ya se devolvió `GRUPO_NO_ENCONTRADO`.
                clase: entrada.clase ?? "ADICIONAL",
                nombre: entrada.nombre,
                esTamano: false,
                esObligatorio: entrada.esObligatorio,
                admiteVarias: entrada.admiteVarias,
                seMuestraEnCarta: entrada.seMuestraEnCarta,
                orden: actuales.reduce((m, g) => Math.max(m, g.grupo.orden), -1) + 1,
                activo: true,
                opciones: opcionesPedidas,
              }
            : {
                ...aPedido(existente),
                nombre: entrada.nombre,
                esObligatorio: entrada.esObligatorio,
                admiteVarias: entrada.admiteVarias,
                seMuestraEnCarta: entrada.seMuestraEnCarta,
                opciones: opcionesPedidas,
              };
        const edicion = await editarOpcionesEnTx(dependencias, tx, contexto, {
          productoId: producto.id,
          versionDeOpcionesEsperada: entrada.versionDeOpcionesEsperada,
          grupos:
            existente === undefined
              ? [...actuales.map(aPedido), pedidoDelGrupo]
              : actuales.map((g) => (g.grupo.id === entrada.grupoId ? pedidoDelGrupo : aPedido(g))),
        });
        if (!edicion.ok) return edicion;

        const desactualizada = entrada.versionDeOpcionesEsperada !== producto.versionDeOpciones;
        let version = edicion.valor.versionDeOpciones;
        let escribio = !edicion.valor.yaEstaba;
        const yaSubio = !edicion.valor.yaEstaba;

        // 2. La marca de la guía.
        const grupo = await tx.opciones.grupoEnLaGuia(empresaId, producto.id, entrada.grupoId);
        if (grupo === null) return err("GRUPO_NO_ENCONTRADO");
        if (grupo.apareceEnLaGuia !== entrada.apareceEnLaGuia) {
          const marca = validarMarcaDeGuia(grupo, entrada.apareceEnLaGuia);
          if (!marca.ok) return marca;
          if (desactualizada) return err("OPCIONES_DESACTUALIZADAS");
          if (
            !(await tx.opciones.marcarGrupoEnLaGuia(empresaId, grupo.id, entrada.apareceEnLaGuia))
          )
            return err("GRUPO_NO_ENCONTRADO");
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: contexto.personaId,
            accion: entrada.apareceEnLaGuia
              ? "GRUPO_MARCADO_EN_LA_GUIA"
              : "GRUPO_SACADO_DE_LA_GUIA",
            entidad: "grupo_de_elecciones",
            entidadId: grupo.id,
            antes: { apareceEnLaGuia: grupo.apareceEnLaGuia },
            despues: { apareceEnLaGuia: entrada.apareceEnLaGuia },
          });
          escribio = true;
        }

        // 3. La descripción compartida de cada opción (la ficha): nada en un grupo de tamaño, nada en una opción desactivada.
        for (const fila of esTamano ? [] : entrada.opciones) {
          if (!fila.activa) continue;
          const texto = (fila.descripcion ?? "").trim();
          const opcion = await tx.fichasDeOpcion.opcionParaVincular(
            empresaId,
            producto.id,
            fila.id,
          );
          if (opcion === null) return fallaEn(fila.clave, "OPCION_NO_ENCONTRADA");
          const vinculada =
            opcion.fichaId === null
              ? null
              : await tx.fichasDeOpcion.bloquear(empresaId, opcion.fichaId);

          if (texto === "") {
            // Sin descripción: la opción queda sin ficha (la ficha compartida no se borra ni se toca).
            if (vinculada === null) continue;
            if (desactualizada) return err("OPCIONES_DESACTUALIZADAS");
            await tx.fichasDeOpcion.vincular(empresaId, producto.id, opcion.id, null);
            await tx.auditoria.registrar({
              empresaId,
              actorPersonaId: contexto.personaId,
              accion: "OPCION_VINCULADA_A_FICHA",
              entidad: "opcion",
              entidadId: opcion.id,
              antes: { fichaId: vinculada.id },
              despues: { fichaId: null },
            });
            escribio = true;
            continue;
          }

          const descripcion = validarDescripcionDeOpcion(texto);
          if (!descripcion.ok) return fallaEn(fila.clave, descripcion.error);
          let ficha = vinculada;
          const porVincular = ficha === null;
          if (ficha === null)
            ficha = await tx.fichasDeOpcion.buscarPorClave(
              empresaId,
              opcion.grupoClave,
              opcion.nombreClave,
            );

          if (ficha === null) {
            // No hay ficha para este grupo y nombre: se crea y se vincula.
            if (desactualizada) return err("OPCIONES_DESACTUALIZADAS");
            const nombre = nombreDeEleccionDesdeTexto(fila.nombre);
            if (!nombre.ok) return fallaEn(fila.clave, "NOMBRE_DE_OPCION_INVALIDO");
            const nueva = await tx.fichasDeOpcion.crear(empresaId, {
              grupoClave: opcion.grupoClave,
              nombre: nombre.valor,
              nombreClave: opcion.nombreClave,
              descripcion: descripcion.valor,
              creadoPor: contexto.personaId,
            });
            await tx.fichasDeOpcion.vincular(empresaId, producto.id, opcion.id, nueva.id);
            await tx.auditoria.registrar({
              empresaId,
              actorPersonaId: contexto.personaId,
              accion: "FICHA_DE_OPCION_CREADA",
              entidad: "ficha_de_opcion",
              entidadId: nueva.id,
              despues: {
                grupo: nueva.grupoClave,
                nombre: nueva.nombre,
                descripcion: nueva.descripcion,
              },
            });
            await tx.auditoria.registrar({
              empresaId,
              actorPersonaId: contexto.personaId,
              accion: "OPCION_VINCULADA_A_FICHA",
              entidad: "opcion",
              entidadId: opcion.id,
              antes: { fichaId: null },
              despues: { fichaId: nueva.id },
            });
            escribio = true;
            continue;
          }

          // La ficha existe (vinculada o hallada por grupo y nombre): reescribir y/o activar, con su control de versión; después, vincular si hacía falta.
          const activaDeseada = fila.fichaActiva ?? ficha.activa;
          const cambiaElTexto = ficha.descripcion !== descripcion.valor;
          const cambiaElEstado = activaDeseada !== ficha.activa;
          if (porVincular && !activaDeseada)
            return fallaEn(fila.clave, "FICHA_DE_OPCION_DESACTIVADA");
          if (cambiaElTexto || cambiaElEstado) {
            if (desactualizada) return err("OPCIONES_DESACTUALIZADAS");
            if (fila.fichaVersion !== ficha.version)
              return fallaEn(fila.clave, "VERSION_DESACTUALIZADA");
            const nueva = await tx.fichasDeOpcion.actualizar(empresaId, ficha.id, ficha.version, {
              descripcion: descripcion.valor,
              activa: activaDeseada,
            });
            if (nueva === null) return fallaEn(fila.clave, "VERSION_DESACTUALIZADA");
            await tx.auditoria.registrar({
              empresaId,
              actorPersonaId: contexto.personaId,
              accion: "FICHA_DE_OPCION_EDITADA",
              entidad: "ficha_de_opcion",
              entidadId: ficha.id,
              antes: { descripcion: ficha.descripcion, activa: ficha.activa },
              despues: { descripcion: nueva.descripcion, activa: nueva.activa },
            });
            ficha = nueva;
            escribio = true;
          }
          if (porVincular) {
            if (desactualizada) return err("OPCIONES_DESACTUALIZADAS");
            await tx.fichasDeOpcion.vincular(empresaId, producto.id, opcion.id, ficha.id);
            await tx.auditoria.registrar({
              empresaId,
              actorPersonaId: contexto.personaId,
              accion: "OPCION_VINCULADA_A_FICHA",
              entidad: "opcion",
              entidadId: opcion.id,
              antes: { fichaId: null },
              despues: { fichaId: ficha.id },
            });
            escribio = true;
          }
        }

        // Una sola subida de la versión de las opciones por «Guardar» (si el grupo ya la subió, no se repite).
        if (escribio && !yaSubio) {
          const subido = await tx.productos.subirVersionDeOpciones(empresaId, producto.id);
          if (subido === null) return err("PRODUCTO_NO_ENCONTRADO");
          version = subido.versionDeOpciones;
        }
        return ok({ versionDeOpciones: version, yaEstaba: !escribio });
      },
    );
    const final = traducir(resultado);
    if (final.ok) return final;
    return err(
      filaConError === undefined
        ? { codigo: final.error }
        : { codigo: final.error, opcion: filaConError },
    );
  };
}
