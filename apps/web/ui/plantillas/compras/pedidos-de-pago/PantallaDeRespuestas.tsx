import { fechaYHoraParaMostrar } from "../../../../../../src/primitivas/tiempo/instante-para-mostrar";
import { ArchivosRecibidos, type AdjuntoRecibidoParaMostrar } from "./ArchivosRecibidos.cliente";
import type { TextosDeRespuestas } from "./textos-de-respuestas";
import estilos from "../Compras.module.css";

/** Lo que la pantalla muestra de una respuesta (lo que entrega el servidor: `respuestas-de-pedidos-web.ts`). */
type RespuestaParaMostrar = Readonly<{
  id: string;
  pedido: string | null;
  sinAsignar: boolean;
  autenticidad: "CONFIABLE" | "DUDOSA" | "DESCONOCIDA";
  remitente: string;
  asunto: string | null;
  cuerpo: string | null;
  recibidaEn: string;
  adjuntos: readonly AdjuntoRecibidoParaMostrar[];
}>;

export type PropsDePantallaDeRespuestas = Readonly<{
  respuestas: readonly RespuestaParaMostrar[];
  textos: TextosDeRespuestas;
  /** La URL firmada de un archivo recibido; `null` si no se pudo. */
  descargar: (respuestaId: string, adjuntoId: string) => Promise<string | null>;
}>;

/** Las marcas de una respuesta: «Sin asignar» si no la mandó el destinatario del pedido, y su autenticidad cuando no es confiable (DEC-COM-206: sin dato nunca es confiable). */
const marcasDe = (r: RespuestaParaMostrar, textos: TextosDeRespuestas): readonly string[] => [
  ...(r.sinAsignar ? [textos.sinAsignar] : []),
  ...(r.autenticidad === "DUDOSA" ? [textos.dudosa] : []),
  ...(r.autenticidad === "DESCONOCIDA" ? [textos.desconocida] : []),
];

/**
 * «Respuestas a los pedidos de pago»: lo que escribió un TERCERO, siempre como TEXTO (React lo escapa; nunca HTML ni enlaces). SOLO LECTURA: es una página de servidor; lo único que responde a un toque es «Descargar» (`ArchivosRecibidos`). El `h1` lo pone el armazón.
 */
export function PantallaDeRespuestas({
  respuestas,
  textos,
  descargar,
}: PropsDePantallaDeRespuestas) {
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
            {r.adjuntos.length === 0 ? null : (
              <ArchivosRecibidos
                respuestaId={r.id}
                adjuntos={r.adjuntos}
                textos={textos}
                descargar={descargar}
              />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
