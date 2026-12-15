import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LA PANTALLA «ARMAR EL SALÓN» (etapa 2 del plano vivo; DDD:174: toda pantalla nueva nace con ficha). Declara lo que la pantalla ofrece: ruta y archivos, el acceso, los botones con la acción de permiso que cada uno
 * envía, los estados y cada texto con SU uso y SU fuente. Misma forma que `ficha-de-mesas.ts` (el tipo se importa de ahí: una regla, un lugar) y la comprueba `ficha-de-editor-del-plano.test.ts` contra el catálogo de textos
 * y el de permisos. No crea acciones ni permisos: declara los que ya existen (`mesas.ver` para leer, `mesas.editar` para guardar: el mismo permiso de armar mesas, decisión del dueño del 11/12/2026). Sin fila de menú: se llega
 * desde la lista de mesas (`/salon/mesas`). Previene: un botón o un texto que nadie aprobó, y una ruta o un archivo que se mueve sin que la ficha lo note.
 */

const MAQUETA_V2 = {
  decidio:
    "el dueño, 12/12/2026 (aprobó la maqueta v2 «Armar el salón»: plano de arquitecto, paleta de ocho figuras, figura elegida, barra fija de guardado y vista del mozo con cuatro orientaciones; textos aceptados por delegación, DEC-SAL-015)",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md, fila 173 (delegación de textos) y la maqueta «Armar el salón» (artifact claude.ai 4ytdz3j8…): sin «Pidió la cuenta» (ese estado no existe en los datos) y con los cuatro lados de la etapa 1",
} as const;
const ETAPA_1 = {
  decidio:
    "el dueño, 11/12/2026 (pidió que cada mozo elija «desde qué lado mira el salón»; textos de los cuatro lados aceptados por delegación, DEC-SAL-013)",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md, fila 173 (delegación de textos) y la maqueta «Armar el salón»; «Desde…» y no «Puerta…» porque la puerta no determina el lado",
} as const;
const DE_LA_PANTALLA_DE_MESAS = {
  decidio:
    "el dueño, 09/11/2026 (aprobó la maqueta `mesas.html`; D115) y 09/11/2026 (aprobó la maqueta `salon.html`: los estados de la mesa)",
  donde:
    "Pedernal-docs 10-ux-ui, maquetas mesas.html (tabla «Textos nuevos») y salon.html (tabla «Estados de la mesa y filtros»); Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md, D115",
} as const;
const EDITOR = "EditorDelSalon.cliente.tsx";
const LIENZO = "LienzoDelPlano.tsx";

export const FICHA_DE_EDITOR_DEL_PLANO = {
  archivos: [
    "apps/web/app/s/app/(operacion)/salon/plano/page.tsx",
    "apps/web/ui/plantillas/salon/EditorDelSalon.cliente.tsx",
    "apps/web/ui/plantillas/salon/PiezasDelEditor.cliente.tsx",
    "apps/web/ui/plantillas/salon/opciones-del-editor.ts",
    "apps/web/ui/plantillas/salon/LienzoDelPlano.tsx",
    "apps/web/ui/plantillas/salon/DibujoDelPlano.tsx",
    "apps/web/ui/plantillas/salon/modelo-del-editor.ts",
    "apps/web/ui/plantillas/salon/textos-del-editor.ts",
    "src/composicion/plano-web.ts",
    "src/composicion/entradas-del-plano.ts",
  ],
  rutas: ["/salon/plano"],
  titulo: "salon.texto.plano_editor_titulo",
  acceso: "mesas.editar",
  botones: [
    {
      id: "guardar",
      texto: "salon.texto.admin_guardar",
      hace: { envia: "mesas.editar" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "salon.texto.plano_editor_titulo": {
      usos: ["título de la pantalla", "enlace desde la lista de mesas"],
      fuente: MAQUETA_V2,
    },
    "salon.texto.grupo_salon": {
      usos: [`${EDITOR} (encabezado del lienzo)`],
      fuente: DE_LA_PANTALLA_DE_MESAS,
    },
    "salon.texto.admin_plano": {
      usos: [`${LIENZO} (rótulo del plano)`],
      fuente: DE_LA_PANTALLA_DE_MESAS,
    },
    "salon.texto.admin_mesa_numero": {
      usos: [`${LIENZO} (nombre de cada mesa)`],
      fuente: DE_LA_PANTALLA_DE_MESAS,
    },
    "salon.texto.admin_numero": {
      usos: [`${EDITOR} (campo de la mesa elegida)`],
      fuente: DE_LA_PANTALLA_DE_MESAS,
    },
    "salon.texto.admin_guardar": {
      usos: [`${EDITOR} (barra fija de abajo)`],
      fuente: DE_LA_PANTALLA_DE_MESAS,
    },
    "salon.texto.estado_libre": {
      usos: [`${EDITOR} (leyenda de la vista del mozo)`],
      fuente: DE_LA_PANTALLA_DE_MESAS,
    },
    "salon.texto.estado_en_pedido": {
      usos: [`${EDITOR} (leyenda de la vista del mozo)`],
      fuente: DE_LA_PANTALLA_DE_MESAS,
    },
    "salon.texto.estado_ocupada": {
      usos: [`${EDITOR} (leyenda de la vista del mozo)`],
      fuente: DE_LA_PANTALLA_DE_MESAS,
    },
    "salon.texto.plano_figura_mesa_redonda": {
      usos: [`${EDITOR} (paleta y nombre de la figura)`],
      fuente: MAQUETA_V2,
    },
    "salon.texto.plano_figura_mesa_cuadrada": {
      usos: [`${EDITOR} (paleta y nombre de la figura)`],
      fuente: MAQUETA_V2,
    },
    "salon.texto.plano_figura_mesa_larga": {
      usos: [`${EDITOR} (paleta y nombre de la figura)`],
      fuente: MAQUETA_V2,
    },
    "salon.texto.plano_figura_barra": {
      usos: [`${EDITOR} (paleta y nombre de la figura)`],
      fuente: MAQUETA_V2,
    },
    "salon.texto.plano_figura_pared": {
      usos: [`${EDITOR} (paleta y nombre de la figura)`],
      fuente: MAQUETA_V2,
    },
    "salon.texto.plano_figura_puerta": {
      usos: [`${EDITOR} (paleta y nombre de la figura)`],
      fuente: MAQUETA_V2,
    },
    "salon.texto.plano_figura_columna": {
      usos: [`${EDITOR} (paleta y nombre de la figura)`],
      fuente: MAQUETA_V2,
    },
    "salon.texto.plano_figura_cocina": {
      usos: [`${EDITOR} (paleta, nombre y rótulo dibujado)`],
      fuente: MAQUETA_V2,
    },
    "salon.texto.plano_editor_girar": {
      usos: [`${EDITOR} (botón de la figura elegida)`],
      fuente: MAQUETA_V2,
    },
    "salon.texto.plano_editor_mas_largo": {
      usos: [`${EDITOR} (botón de la barra y la pared)`],
      fuente: MAQUETA_V2,
    },
    "salon.texto.plano_editor_mas_corto": {
      usos: [`${EDITOR} (botón de la barra y la pared)`],
      fuente: MAQUETA_V2,
    },
    "salon.texto.plano_editor_quitar": {
      usos: [`${EDITOR} (botón de la figura elegida)`],
      fuente: MAQUETA_V2,
    },
    "salon.texto.plano_editor_descartar": {
      usos: [`${EDITOR} (barra fija de abajo)`],
      fuente: MAQUETA_V2,
    },
    "salon.texto.plano_editor_mozo": {
      usos: [`${EDITOR} (título de la vista del mozo)`],
      fuente: MAQUETA_V2,
    },
    "salon.texto.plano_orientacion": {
      usos: [`${EDITOR} (rótulo de los cuatro lados)`],
      fuente: ETAPA_1,
    },
    "salon.texto.plano_orientacion_abajo": {
      usos: [`${EDITOR} (lado de la vista del mozo)`],
      fuente: ETAPA_1,
    },
    "salon.texto.plano_orientacion_izquierda": {
      usos: [`${EDITOR} (lado de la vista del mozo)`],
      fuente: ETAPA_1,
    },
    "salon.texto.plano_orientacion_arriba": {
      usos: [`${EDITOR} (lado de la vista del mozo)`],
      fuente: ETAPA_1,
    },
    "salon.texto.plano_orientacion_derecha": {
      usos: [`${EDITOR} (lado de la vista del mozo)`],
      fuente: ETAPA_1,
    },
    "salon.texto.plano_editor_aviso_superpuestas": {
      usos: [`${EDITOR} (barra fija de abajo; bloquea «Guardar»)`],
      fuente: MAQUETA_V2,
    },
    "salon.texto.plano_editor_aviso_numeros": {
      usos: [`${EDITOR} (barra fija de abajo; bloquea «Guardar»)`],
      fuente: MAQUETA_V2,
    },
    "salon.texto.plano_editor_aviso_sin_guardar": {
      usos: [`${EDITOR} (barra fija de abajo)`],
      fuente: MAQUETA_V2,
    },
    "salon.texto.plano_editor_guardado": {
      usos: [`${EDITOR} (barra fija de abajo)`],
      fuente: MAQUETA_V2,
    },
    "salon.texto.plano_editor_aviso_cuenta_abierta": {
      usos: [
        `${EDITOR} (barra fija de abajo, al tocar una mesa con cuenta abierta)`,
        `${LIENZO} (nombre de la mesa bloqueada)`,
      ],
      fuente: MAQUETA_V2,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
