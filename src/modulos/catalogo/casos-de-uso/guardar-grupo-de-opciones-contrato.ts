import type { ErrorDeCatalogo } from "./errores";

/**
 * CONTRATO de «Guardar» del grupo de opciones del administrador (maqueta aprobada por el dueño el 02/12/2026): UNA acción de servidor, UNA transacción, todo o nada. Guarda, del
 * grupo de un producto, lo que la pantalla edita junto: el grupo y sus opciones (nombre, recargo, quitar), la marca «aparece en la guía» y la descripción de cada opción (la ficha
 * compartida: crear, reescribir, vincular, desvincular, activar o desactivar). Acción `opciones.editar`, alcance TODAS, siempre dentro de la empresa del contexto.
 *
 * REGLAS (las prueban los tests de integración de la acción, con Postgres y roles reales):
 *  - Candado del grupo: `versionDeOpcionesEsperada` es la `versionDeOpciones` del PRODUCTO que la pantalla leyó al abrir (la misma de editarOpciones, copiarOpciones y vincularFichaDeOpcion).
 *    Si cambió y el pedido cambia algo: `OPCIONES_DESACTUALIZADAS`, sin escribir nada. Cada ficha con `fichaVersion` se compara con la versión que la pantalla leyó: si otra persona
 *    (por ejemplo desde otro plato) la cambió, `VERSION_DESACTUALIZADA`, también sin escribir nada. Las dos se muestran con el mismo aviso («Otra persona cambió las opciones»).
 *  - Repetición: el pedido describe el ESTADO FINAL del grupo. Si ya está así, `yaEstaba: true` sin escribir ni auditar (aunque la versión esperada sea vieja); repetir el mismo
 *    pedido nunca duplica una opción, una ficha ni una auditoría. Las opciones nuevas llevan el `id` que genera quien llama: repetir el pedido con los mismos ids es lo mismo.
 *  - Conjunto final: las opciones del grupo que no figuran en `opciones` quedan desactivadas (nada se borra). Un grupo de tamaño (VARIANTE) no admite `apareceEnLaGuia: true` ni
 *    descripciones (`GRUPO_DE_TAMANO_NO_VA_A_LA_GUIA` / `DESCRIPCION_EN_GRUPO_DE_TAMANO`): se rechazan, no se ignoran en silencio.
 *  - Descripción de cada opción (`descripcion`): vacía o `null` = la opción queda SIN ficha (si tenía vínculo se saca solo de esa opción; la ficha no se borra). Con texto: si ya hay una
 *    ficha por (grupo, nombre de la opción), comparados por clave, se vincula a ella y, si el texto cambió, se REESCRIBE la compartida (la ven todos los platos que la usan); si no hay,
 *    se crea y se vincula. `fichaActiva` (solo si la opción ya tenía ficha) activa o desactiva la compartida; desactivarla no desvincula. 1 a 120 caracteres, lista de permitidos.
 *  - Auditoría en la misma transacción: una entrada por lo que cambió (opciones, marca de la guía, cada ficha).
 *  - ALTA de un grupo nuevo (decisión del orquestador, 02/12/2026): con `clase` y un `grupoId` que no existe en el producto (lo genera quien llama: es la clave de idempotencia), el grupo se CREA en
 *    la misma transacción, con sus opciones, su marca de guía y sus descripciones, todo o nada. `clase` solo vale si el grupo no existe (con el grupo ya creado, la misma `clase` es lo mismo; otra es
 *    `CLASE_DE_GRUPO_INVALIDA`); la variante de tamaño no se crea por acá. Repetir el alta con el mismo `grupoId` es `yaEstaba`. Sin `clase`, un `grupoId` que no existe es `GRUPO_NO_ENCONTRADO`.
 *  - Errores de una fila llevan `opcion` = la `clave` que mandó la pantalla para esa fila, así el mensaje sale en su campo.
 */
export type OpcionAGuardar = Readonly<{
  /** El `id` de la opción. Para una opción nueva lo genera quien llama (es su clave de idempotencia). */
  id: string;
  /** La clave de la fila en el formulario; vuelve tal cual en el error de esa fila. No se guarda. */
  clave: string;
  nombre: string;
  /** Recargo de la empresa, texto decimal exacto en ARS con IVA incluido (como en editarOpciones). */
  recargo: string;
  /** `false` = la opción queda desactivada. */
  activa: boolean;
  /** La descripción compartida de la opción (1 a 120). Vacía o `null` = sin ficha. */
  descripcion: string | null;
  /** La versión de la ficha que la pantalla leyó; `null` si la opción no tenía ficha. */
  fichaVersion: number | null;
  /** Estado deseado de la ficha ya existente; `null` si la opción no tenía ficha (la que se crea nace activa). */
  fichaActiva: boolean | null;
}>;

export type EntradaDeGuardarGrupoDeOpciones = Readonly<{
  productoId: string;
  /** El grupo que se guarda. Para un grupo NUEVO lo genera quien llama (junto con `clase`). */
  grupoId: string;
  /** Solo para el ALTA de un grupo que todavía no existe: su clase. La variante de tamaño no se crea por acá. */
  clase?: "INCLUIDA" | "ADICIONAL" | undefined;
  /** La `versionDeOpciones` del producto que la pantalla leyó al abrir el grupo (en un alta, la del producto). */
  versionDeOpcionesEsperada: number;
  nombre: string;
  esObligatorio: boolean;
  admiteVarias: boolean;
  seMuestraEnCarta: boolean;
  /** `true` pone el grupo en la guía de la carta; en un grupo de tamaño, siempre `false`. */
  apareceEnLaGuia: boolean;
  /** El conjunto FINAL de opciones del grupo, en su orden. */
  opciones: readonly OpcionAGuardar[];
}>;

export type SalidaDeGuardarGrupoDeOpciones = Readonly<{
  /** La versión de las opciones del producto después de guardar (la que la pantalla debe usar para el próximo «Guardar»). */
  versionDeOpciones: number;
  /** `true` si no hubo nada que escribir (el grupo ya estaba así). */
  yaEstaba: boolean;
}>;

/** El error de «Guardar»: el código del catálogo y, si es de una fila, la `clave` que mandó la pantalla para ella. */
export type ErrorDeGuardarGrupoDeOpciones = Readonly<{
  codigo: ErrorDeCatalogo;
  opcion?: string;
}>;
