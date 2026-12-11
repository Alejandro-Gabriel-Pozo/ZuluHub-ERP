import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LA PESTAÑA «DIFERENCIAS OBSERVADAS» DE STOCK (lectura; PR-STK-OBS; DEC-STK-022 y DEC-STK-023; DDD:174: toda pantalla tiene su ficha). Declara lo que la pantalla ofrece: ruta y archivos, el
 * acceso, los botones, los estados y cada texto con SU uso y SU fuente. Misma forma que `ficha-de-valorizado-de-stock.ts` y la comprueba `ficha-de-existencias-y-movimientos.test.ts` contra el catálogo.
 * Muestra, por depósito e ingrediente de la sucursal elegida, lo que faltó o sobró entre conteos en el período (por fecha del conteo de cierre): cuánto, qué parte del consumo, cuánto vale al costo del ajuste
 * del cierre (o «Sin costo», nunca cero), por día y con sus marcas (receta que cambió, varias recetas, período único, intervalo distinto, libro que cambió después del conteo, ajustes y traspasos). Es para
 * mirar (dueño, 08/12/2026): no guarda nada, no cambia costos ni recetas y no dice por qué faltó, y la pantalla lo dice con su límite. La pestaña se ofrece solo con `costos.ver` (gerente y administrador) y
 * el servidor lo vuelve a exigir en la consulta. El depósito se elige con enlaces (DEC-1023), sin depósito van todos (cada uno en su fila), y la sucursal la fija el servidor.
 * Previene: un texto que nadie aprobó, un costo que ve quien no debe, o una diferencia presentada como causa.
 */

const OBSERVADA_DEL_ORQUESTADOR = {
  decidio:
    "el dueño, 08/12/2026 («solo para mirar», DEC-STK-022); los textos de la pantalla los acepta el orquestador por delegación del dueño (fila 173) el 10/12/2026; DEC-STK-023",
  donde:
    "arquitectura/decisiones/registro/DEC-STK-022.json; arquitectura/decisiones/registro/DEC-STK-023.json",
} as const;
const MAQUETA_DE_STOCK = {
  decidio:
    "el dueño, 09/11/2026 (aprobó la tabla «Textos nuevos» de la maqueta `stock.html`; decisión D125 de Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md)",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta stock.html (tabla «Textos nuevos», filas «Pantallas» y «Movimientos»)",
} as const;
const CARGA_INICIAL_APROBADA = {
  decidio:
    "el dueño, 25/11/2026 (fila 449: «Valor» de la carga inicial); su reutilización la acepta el orquestador por delegación del dueño (fila 173); DEC-STK-003 y DEC-STK-023",
  donde:
    "arquitectura/decisiones/registro/DEC-STK-003.json; arquitectura/decisiones/registro/DEC-STK-023.json",
} as const;
const LISTADOS_YA_APROBADOS = {
  decidio:
    "el dueño (claves genéricas de listados «Desde», «Hasta» y «Aplicar filtros», ya aprobadas en fiscal); su reutilización la acepta el orquestador por delegación del dueño (fila 173); DEC-STK-023",
  donde:
    "arquitectura/decisiones/registro/DEC-STK-023.json; Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md",
} as const;
const PANTALLA = "PantallaDeDiferencias.tsx";
const MODELO = "modelo-de-diferencias.ts";

const del = (uso: string) => ({ usos: [uso], fuente: OBSERVADA_DEL_ORQUESTADOR });

export const FICHA_DE_DIFERENCIAS_OBSERVADAS = {
  archivos: [
    "apps/web/app/s/app/(operacion)/stock/diferencias/page.tsx",
    "apps/web/ui/plantillas/stock/diferencias/PantallaDeDiferencias.tsx",
    "apps/web/ui/plantillas/stock/diferencias/FormularioDeDiferencias.cliente.tsx",
    "apps/web/ui/plantillas/stock/diferencias/modelo-de-diferencias.ts",
    "apps/web/ui/plantillas/stock/lectura/SelectorDeDeposito.tsx",
  ],
  rutas: ["/stock/diferencias"],
  titulo: "stock.observada.pantalla",
  acceso: "costos.ver",
  botones: [
    {
      id: "aplicar",
      texto: "fiscal.pantalla.listado_aplicar",
      hace: { navega: "/stock/diferencias" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "stock.observada.pantalla": del("título de la pantalla y de la pestaña"),
    "stock.observada.aviso": del(PANTALLA + " (qué muestra la pantalla)"),
    "stock.observada.limite": del(PANTALLA + " (lo que la pantalla no puede decir)"),
    "stock.observada.faltan_conteos": del(PANTALLA + " (artículo sin dos conteos en el período)"),
    "stock.observada.falto": del(MODELO + " (rótulo de lo que faltó)"),
    "stock.observada.sobro": del(MODELO + " (rótulo de lo que sobró)"),
    "stock.observada.porcentaje": del(PANTALLA + " (rótulo de la parte del consumo)"),
    "stock.observada.sin_consumo": del(PANTALLA + " (período sin consumo para comparar)"),
    "stock.observada.dias": del(MODELO + " (duración del período)"),
    "stock.observada.intervalo_distinto": del(MODELO + " (duración distinta de la anterior)"),
    "stock.observada.por_dia": del(MODELO + " (lo que faltó o sobró por día)"),
    "stock.observada.estable": del(PANTALLA + " (igual que el período anterior)"),
    "stock.observada.varias_recetas": del(MODELO + " (marca del período)"),
    "stock.observada.receta_cambio": del(MODELO + " (marca del período)"),
    "stock.observada.unico": del(MODELO + " (marca del período)"),
    "stock.observada.libro_cambio": del(MODELO + " (marca del período)"),
    "stock.observada.ajustes": del(MODELO + " (ajustes manuales del período)"),
    "stock.observada.traspasos": del(MODELO + " (traspasos del período)"),
    "stock.observada.receta_real": del(MODELO + " (receta real contra la declarada)"),
    "stock.pantalla.depositos": {
      usos: ["rótulo del selector de depósitos (enlaces)"],
      fuente: MAQUETA_DE_STOCK,
    },
    "stock.accion.articulo": {
      usos: [PANTALLA + " (nombre de la lista de artículos para el lector de pantalla)"],
      fuente: MAQUETA_DE_STOCK,
    },
    "stock.accion.sin_costo": {
      usos: [PANTALLA + " (período cuyo ajuste de cierre no tiene costo)"],
      fuente: MAQUETA_DE_STOCK,
    },
    "stock.carga.valor": {
      usos: [PANTALLA + " (rótulo del valor de lo que faltó o sobró)"],
      fuente: CARGA_INICIAL_APROBADA,
    },
    "fiscal.pantalla.listado_rotulo_desde": {
      usos: ["FormularioDeDiferencias.cliente.tsx (primera fecha del período)"],
      fuente: LISTADOS_YA_APROBADOS,
    },
    "fiscal.pantalla.listado_rotulo_hasta": {
      usos: ["FormularioDeDiferencias.cliente.tsx (última fecha del período)"],
      fuente: LISTADOS_YA_APROBADOS,
    },
    "fiscal.pantalla.listado_aplicar": {
      usos: ["FormularioDeDiferencias.cliente.tsx (botón que aplica el período)"],
      fuente: LISTADOS_YA_APROBADOS,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
