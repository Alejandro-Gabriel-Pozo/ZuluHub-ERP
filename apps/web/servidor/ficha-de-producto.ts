import "server-only";
import { redirect } from "next/navigation";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  guardarLaFichaDeProducto,
  verLaFichaDeProducto,
  type DependenciasDeFichaDeProductoWeb,
  type FichaParaLaPantalla,
} from "../../../src/composicion/ficha-de-producto-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { conAvisoDeGuardado } from "../ui/patrones/guardado";
import { rutaDeLaFicha } from "../ui/plantillas/catalogo/modelo-de-ficha-de-producto";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { fijarElControl, fijarElLote } from "./control-de-stock";
import { puedeControlarElStock } from "./ofertas-de-catalogo";
import { puedeEnStock } from "./ofertas-de-stock";
import { textoDe } from "./formularios-de-caja";
import { dependenciasDeSesion } from "./sesion";

/**
 * La ficha de datos de un producto (A1, T2a): la lectura y la acción de guardar. Finas a propósito (ADR-015, punto 2): resuelven QUIÉN y DÓNDE actúa (`conLaEmpresa`: sesión,
 * origen propio y empresa elegida, nunca los que diga el navegador) y llaman a `src/composicion/ficha-de-producto-web.ts`, donde se prueba el resto. El permiso (`productos.ver` /
 * `productos.editar`) y la validez de cada dato los decide el servidor, dentro de la transacción: la pantalla no valida nada. Del formulario solo se toman los campos que la
 * acción declara; el id y la versión no viajan en el formulario: los fija la página al armar la acción (`bind`). Cómo se repite sin duplicar: guardar lo ya guardado no escribe;
 * con una versión vieja el servidor rechaza.
 *
 * El tilde «Se controla el stock» viaja en el mismo formulario y con el mismo «Guardar», pero son DOS transacciones, en este orden: primero el control (módulo `stock`) y después la ficha
 * (módulo `catalogo`). Si el control falla, la ficha NO se guarda; si el control entra y la ficha se rechaza (otra persona guardó antes), el tilde queda cambiado y la pantalla muestra el
 * error de la ficha: no es un estado inválido (el tilde no depende de los datos de la ficha) y repetir «Guardar» es seguro (los dos casos de uso responden «ya estaba» sin escribir). El
 * control solo se toca si la página lo dibujó (`controlVisto !== null`) y la persona puede cambiarlo (`puedeControlarElStock`, calculado de nuevo acá: una casilla apagada no viaja en el
 * formulario y no debe leerse como «desmarcar»). La casilla marcada viaja como `on`; desmarcada no viaja.
 *
 * «Controlar por lote» sigue las mismas reglas (`loteVisto`), después del control de stock y solo si el producto sigue controlándolo. El permiso es el de la dirección pedida.
 */

const dependencias: DependenciasDeFichaDeProductoWeb = {
  transacciones: web.transaccionesDeCatalogo,
  reglas: web.reglasDeCatalogo,
  editarProductoEnTx: web.editarProductoEnTx,
  editarSeccionDeCartaDeProductoEnTx: web.editarSeccionDeCartaDeProductoEnTx,
  editarFotoDeProductoEnTx: web.editarFotoDeProductoEnTx,
  consultas: web.consultasDeCatalogo,
  respuesta: dependenciasDeSesion.respuesta,
};

/** Los datos de un producto de la empresa, con el contexto que ya resolvió la página. */
export function cargarLaFicha(
  contexto: ContextoOperativo,
  productoId: string,
): Promise<Respuesta<FichaParaLaPantalla>> {
  return verLaFichaDeProducto(dependencias, contexto, productoId);
}

/** El valor de un campo del formulario si vino como texto; si no vino (o no es texto), `undefined`: el servidor conserva lo guardado. */
const textoSiVino = (datos: FormData, nombre: string): string | undefined =>
  typeof datos.get(nombre) === "string" ? textoDe(datos, nombre) : undefined;

/**
 * El tilde «Mostrar en la carta» (DEC-CAT-044): no viaja como casilla nativa (una casilla destildada no manda nada, y acá «ausente» significa «conserva
 * lo guardado», no «false»); la pantalla lo manda siempre que dibuja el campo de la foto, como `"true"` o `"false"` (mismo patrón que `logoVisible`
 * del portal). Cualquier otro valor (o ausente) conserva lo guardado.
 */
const booleanoSiVino = (datos: FormData, nombre: string): boolean | undefined => {
  const valor = textoSiVino(datos, nombre);
  return valor === "true" ? true : valor === "false" ? false : undefined;
};

/** Guarda los datos del producto; si sale bien, vuelve a su ficha (con la versión nueva); si no, devuelve el error ya traducido. */
export async function guardarLaFicha(
  productoId: string,
  versionEsperada: number,
  controlVisto: boolean | null,
  loteVisto: boolean | null,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa(async (contexto) => {
    if (controlVisto !== null && (await puedeControlarElStock(contexto))) {
      const pedido = datos.get("seControlaElStock") === "on";
      if (pedido !== controlVisto) {
        const control = await fijarElControl(
          contexto,
          productoId,
          pedido,
          datos.get("confirmarCuentasAbiertas") === "1",
        );
        if (!control.ok) return control;
      }
    }
    const sigueControlado =
      controlVisto === true &&
      (!(await puedeControlarElStock(contexto)) || datos.get("seControlaElStock") === "on");
    if (
      loteVisto !== null &&
      sigueControlado &&
      (await puedeEnStock(contexto, loteVisto ? "lotes.dejar_de_controlar" : "lotes.controlar"))
    ) {
      const pedido = datos.get("controlarPorLote") === "on";
      if (pedido !== loteVisto) {
        const lote = await fijarElLote(contexto, productoId, pedido);
        if (!lote.ok) return lote;
      }
    }
    return guardarLaFichaDeProducto(dependencias, contexto, {
      productoId,
      versionEsperada,
      nombre: textoDe(datos, "nombre"),
      nombreDeCocina: textoSiVino(datos, "nombreDeCocina"),
      codigo: textoSiVino(datos, "codigo"),
      codigoDeBarras: textoSiVino(datos, "codigoDeBarras"),
      alicuota: textoSiVino(datos, "alicuota"),
      seccionDeCartaId: textoSiVino(datos, "seccionDeCartaId"),
      foto: textoSiVino(datos, "foto"),
      fotoVisible: booleanoSiVino(datos, "fotoVisible"),
    });
  });
  if (!respuesta.ok) return { error: respuesta.error };
  redirect(conAvisoDeGuardado(rutaDeLaFicha(respuesta.dato.productoId)));
}
