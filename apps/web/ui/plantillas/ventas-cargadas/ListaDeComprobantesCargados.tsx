import { Insignia } from "../../componentes/Insignia";
import { PaginaSiguiente } from "../../patrones/PaginaSiguiente";
import type { EnlaceDePaginaSiguiente } from "../../patrones/paginacion-por-cursor";
import { Pila } from "../../primitivas/Pila";
import estilos from "./ComprobantesCargados.module.css";
import type { TarjetaDeComprobante } from "./modelo-de-comprobantes-cargados";

export type PropsDeListaDeComprobantesCargados = Readonly<{
  tarjetas: readonly TarjetaDeComprobante[];
  siguiente: EnlaceDePaginaSiguiente;
  /** Nombre accesible de la lista («Comprobantes de venta cargados»). */
  nombre: string;
}>;

/**
 * Las tarjetas de la lista (CVC-3b-2): cada comprobante con su tipo y número, el total, «fecha · cliente · sucursal» y su estado; el anulado va tachado con «Reemplazada por la {número}» o el motivo y la nota dice
 * «Sobre la factura {número}». Cada tarjeta lleva al detalle. Lista vacía: SIN texto (no hay uno aprobado, S-4 de la ficha CVC-3b). Sin ningún texto propio: todo llega resuelto.
 */
export function ListaDeComprobantesCargados({
  tarjetas,
  siguiente,
  nombre,
}: PropsDeListaDeComprobantesCargados) {
  return (
    <Pila separacion={3}>
      <ul className={estilos["tarjetas"]} aria-label={nombre}>
        {tarjetas.map((t) => (
          <li key={t.id}>
            <a
              href={t.href}
              className={`${estilos["tarjeta"] ?? ""} ${t.anulada ? (estilos["anulada"] ?? "") : ""}`.trim()}
            >
              <span className={estilos["cabecera"]}>
                <span className={estilos["titulo"]}>{t.titulo}</span>
                <span className={estilos["importe"]}>{t.importe}</span>
              </span>
              <span className={estilos["suave"]}>{t.linea}</span>
              {t.estado === null &&
              t.anulacion === null &&
              t.sobre === null &&
              t.sinCobro === null ? null : (
                <span className={estilos["suave"]}>
                  {t.estado === null ? null : (
                    <Insignia tono={t.anulada ? "aviso" : "neutro"}>{t.estado}</Insignia>
                  )}
                  {t.anulacion === null ? null : ` ${t.anulacion}`}
                  {t.sobre === null ? null : ` ${t.sobre}`}
                  {t.sinCobro === null ? null : ` · ${t.sinCobro}`}
                </span>
              )}
            </a>
          </li>
        ))}
      </ul>
      <PaginaSiguiente enlace={siguiente} />
    </Pila>
  );
}
