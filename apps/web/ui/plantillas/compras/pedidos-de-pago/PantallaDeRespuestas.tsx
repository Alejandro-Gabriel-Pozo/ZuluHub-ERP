import type { RespuestaParaLaPantalla } from "../../../../../../src/composicion/respuestas-de-pedidos-web";
import { fechaYHoraParaMostrar } from "../../../../../../src/primitivas/tiempo/instante-para-mostrar";
import type { TextosDeRespuestas } from "./textos-de-respuestas";
import estilos from "../Compras.module.css";

export type PropsDePantallaDeRespuestas = Readonly<{
  respuestas: readonly RespuestaParaLaPantalla[];
  textos: TextosDeRespuestas;
}>;

/** Las marcas de una respuesta: «Sin asignar» si no la mandó el destinatario del pedido, y su autenticidad cuando no es confiable (DEC-COM-206: sin dato nunca es confiable). */
const marcasDe = (r: RespuestaParaLaPantalla, textos: TextosDeRespuestas): readonly string[] => [
  ...(r.sinAsignar ? [textos.sinAsignar] : []),
  ...(r.autenticidad === "DUDOSA" ? [textos.dudosa] : []),
  ...(r.autenticidad === "DESCONOCIDA" ? [textos.desconocida] : []),
];

/**
 * «Respuestas a los pedidos de pago»: lo que escribió un TERCERO, siempre como TEXTO (React lo escapa; nunca HTML ni enlaces). SOLO LECTURA, sin estado: es una página de servidor. El `h1` lo pone el armazón.
 */
export function PantallaDeRespuestas({ respuestas, textos }: PropsDePantallaDeRespuestas) {
  if (respuestas.length === 0) {
    return (
      <div className={estilos["cuerpo"]}>
        <p className={estilos["suave"]}>{textos.sinResultados}</p>
      </div>
    );
  }
  return (
    <div className={estilos["cuerpo"]}>
      <ul className={estilos["lista"]}>
        {respuestas.map((r) => (
          <li key={r.id} className={estilos["tarjeta"]}>
            {r.pedido === null ? null : (
              <h2 className={estilos["titulo"]}>{`${textos.pedido} ${r.pedido}`}</h2>
            )}
            {marcasDe(r, textos).map((marca) => (
              <strong key={marca}>{marca}</strong>
            ))}
            <span className={estilos["segunda"]}>
              {`${r.remitente} · ${fechaYHoraParaMostrar(r.recibidaEn)}`}
            </span>
            {r.asunto === null ? null : <span>{r.asunto}</span>}
            {r.cuerpo === null ? null : <p className={estilos["mensaje"]}>{r.cuerpo}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
