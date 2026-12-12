import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { GIROS, type Giro } from "./modelo-de-orientacion";
import { OPCIONES } from "./opciones-del-editor";

/**
 * Los textos de «Armar el salón» (etapa 2 del plano vivo), resueltos en el servidor con el diccionario de la empresa (`salon.texto.plano_*`, con su fuente en `catalogo-salon.ts` y en la ficha del editor). Lo que lleva un
 * número («La mesa N tiene una cuenta abierta…», «Mesa N») viaja como plantilla con `{numero}`: el navegador solo completa el número. Ningún texto se arma a mano acá: solo se eligen los aprobados.
 */
export type TextosDelEditor = Readonly<{
  plano: string;
  salon: string;
  /** El nombre de cada figura de la paleta, por el id de la opción (`MESA_REDONDA`…). */
  opciones: Readonly<Record<string, string>>;
  numero: string;
  girar: string;
  masLargo: string;
  masCorto: string;
  quitar: string;
  guardar: string;
  descartar: string;
  mozo: string;
  orientacion: string;
  lados: readonly Readonly<{ giro: Giro; texto: string }>[];
  libre: string;
  enPedido: string;
  ocupada: string;
  /** «Mesa {numero}». */
  mesaN: string;
  avisoSuperpuestas: string;
  avisoNumeros: string;
  avisoSinGuardar: string;
  guardado: string;
  /** «La mesa {numero} tiene una cuenta abierta: no se puede mover ni quitar.» */
  avisoCuentaAbierta: string;
}>;

const CLAVE_DEL_LADO = {
  0: "salon.texto.plano_orientacion_abajo",
  90: "salon.texto.plano_orientacion_izquierda",
  180: "salon.texto.plano_orientacion_arriba",
  270: "salon.texto.plano_orientacion_derecha",
} as const satisfies Record<Giro, string>;

export function armarLosTextosDelEditor(d: DiccionarioResuelto): TextosDelEditor {
  return {
    plano: texto(d, "salon.texto.admin_plano"),
    salon: texto(d, "salon.texto.grupo_salon"),
    opciones: Object.fromEntries(OPCIONES.map((o) => [o.id, texto(d, o.clave)])),
    numero: texto(d, "salon.texto.admin_numero"),
    girar: texto(d, "salon.texto.plano_editor_girar"),
    masLargo: texto(d, "salon.texto.plano_editor_mas_largo"),
    masCorto: texto(d, "salon.texto.plano_editor_mas_corto"),
    quitar: texto(d, "salon.texto.plano_editor_quitar"),
    guardar: texto(d, "salon.texto.admin_guardar"),
    descartar: texto(d, "salon.texto.plano_editor_descartar"),
    mozo: texto(d, "salon.texto.plano_editor_mozo"),
    orientacion: texto(d, "salon.texto.plano_orientacion"),
    lados: GIROS.map((giro) => ({ giro, texto: texto(d, CLAVE_DEL_LADO[giro]) })),
    libre: texto(d, "salon.texto.estado_libre"),
    enPedido: texto(d, "salon.texto.estado_en_pedido"),
    ocupada: texto(d, "salon.texto.estado_ocupada"),
    mesaN: texto(d, "salon.texto.admin_mesa_numero", { numero: "{numero}" }),
    avisoSuperpuestas: texto(d, "salon.texto.plano_editor_aviso_superpuestas"),
    avisoNumeros: texto(d, "salon.texto.plano_editor_aviso_numeros"),
    avisoSinGuardar: texto(d, "salon.texto.plano_editor_aviso_sin_guardar"),
    guardado: texto(d, "salon.texto.plano_editor_guardado"),
    avisoCuentaAbierta: texto(d, "salon.texto.plano_editor_aviso_cuenta_abierta", {
      numero: "{numero}",
    }),
  };
}
