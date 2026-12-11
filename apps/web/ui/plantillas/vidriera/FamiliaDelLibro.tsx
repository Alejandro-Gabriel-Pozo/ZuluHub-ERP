import type { TextosDeVidriera } from "../../../../../src/capacidades/experiencia/vidriera/textos";
import type {
  VistaDeFamilia,
  VistaDeProducto,
} from "../../../../../src/capacidades/experiencia/vidriera/vista";
import { SoloLector } from "../../primitivas/SoloLector";
import { ItemDelLibro, alTocarElProducto } from "./ItemDelLibro";
import estilos from "./PlantillaLibro.module.css";

type Props = Readonly<{
  familia: VistaDeFamilia;
  textos: TextosDeVidriera;
  alAbrir: (producto: VistaDeProducto) => void;
}>;

/** El nombre que se ve dentro del grupo: el corto, o el completo si el producto no lo tiene. */
const nombreVisible = (m: VistaDeFamilia["productos"][number]): string =>
  m.nombreEnLaFamilia ?? m.producto.nombre;

/** «Chico $ 3.000 · Mediano $ 3.800»: cada medida con su precio queda junta (espacio de no corte) y el renglón solo se parte entre una medida y otra. */
const lineaDeMedidas = (p: VistaDeProducto): string =>
  p.tamanos.map((t) => `${t.nombre} ${t.precio}`.replaceAll(" ", "\u00a0")).join(" · ");

/**
 * Una familia en el Libro (FAM-2c/2d; regla aprobada: maqueta `familias.html` y ficha FAM §2). La forma ya viene decidida por la lectura (`formaDeLaFamilia`); acá solo se dibuja:
 *  - `LINEA` (todos al mismo precio): el nombre de la familia y el precio una vez, y debajo los nombres dentro de la familia en un renglón de texto corrido, con el estilo de la descripción de un producto;
 *  - `TABLA` (hasta 3 medidas): filas = productos, columnas = medidas, el precio en cada celda; la celda de una medida que el producto no ofrece queda vacía;
 *  - `LISTA` (más de 3 medidas): una línea por producto con el precio de cada medida;
 *  - `EN_FILA` (la eligió la persona): el título y una línea por producto con su nombre y su precio.
 * Con `LINEA` y precios distintos («Descripción» elegida), los productos con otro precio van aparte, cada uno con su nombre y su precio, debajo de la línea.
 * El nombre completo sigue siendo la dirección y la tarjeta de cada producto: el corto es solo presentación.
 */
export function FamiliaDelLibro({ familia, textos, alAbrir }: Props) {
  const primero = familia.productos[0]?.producto.segmento ?? "";
  const idDelTitulo = `pd-libro-familia-${primero}`;
  const { forma } = familia;

  if (forma.tipo === "LINEA") {
    const aparte = new Set(forma.aparte.map((m) => m.producto.segmento));
    const enLaLinea = familia.productos.filter((m) => !aparte.has(m.producto.segmento));
    return (
      <li
        className={
          forma.aparte.length === 0
            ? `${estilos["familia"]} ${estilos["familiaConCierre"]}`
            : estilos["familia"]
        }
      >
        <div className={estilos["cabeceraDeLaFamilia"]}>
          <h3 id={idDelTitulo} className={estilos["tituloDeLaFamilia"]}>
            {familia.nombre}
          </h3>
          <p className={estilos["precio"]}>{forma.precio}</p>
        </div>
        <p className={estilos["descripcion"]}>{enLaLinea.map(nombreVisible).join(", ")}</p>
        {forma.aparte.length === 0 ? null : (
          <ul className={estilos["items"]}>
            {forma.aparte.map((m) => (
              <ItemDelLibro
                key={m.producto.segmento}
                producto={m.producto}
                textos={textos}
                alAbrir={alAbrir}
                indice={`pd-libro-${m.producto.segmento}`}
                nombreVisible={nombreVisible(m)}
              />
            ))}
          </ul>
        )}
      </li>
    );
  }

  if (forma.tipo === "TABLA") {
    return (
      <li className={`${estilos["familia"]} ${estilos["familiaConCierre"]}`}>
        <table className={estilos["tabla"]}>
          <caption>
            <SoloLector>{familia.nombre}</SoloLector>
          </caption>
          <thead>
            <tr>
              <th scope="col" className={estilos["tituloDeLaFamilia"]}>
                {familia.nombre}
              </th>
              {forma.medidas.map((medida) => (
                <th scope="col" key={medida} className={estilos["medida"]}>
                  {medida}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {familia.productos.map((m, i) => (
              <tr key={m.producto.segmento}>
                <th scope="row" className={estilos["filaDeLaTabla"]}>
                  <a
                    href={m.producto.href}
                    className={estilos["itemEnlace"]}
                    data-segmento={m.producto.segmento}
                    onClick={(evento) => {
                      alTocarElProducto(evento, m.producto, alAbrir);
                    }}
                  >
                    {nombreVisible(m)}
                  </a>
                  {m.producto.agotado ? (
                    <p className={estilos["agotado"]}>{textos.agotado}</p>
                  ) : null}
                </th>
                {(forma.celdas[i] ?? []).map((celda, j) => (
                  <td key={forma.medidas[j]} className={estilos["celda"]}>
                    {celda ?? <span aria-hidden="true">—</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </li>
    );
  }

  // `LISTA` (más de 3 medidas) y `EN_FILA`: el título y una línea por producto; la lista lleva las medidas con su precio, la fila el precio de lista.
  return (
    <li className={estilos["familia"]}>
      <h3 id={idDelTitulo} className={estilos["tituloDeLaFamilia"]}>
        {familia.nombre}
      </h3>
      <ul className={estilos["items"]} aria-labelledby={idDelTitulo}>
        {familia.productos.map((m) => (
          <ItemDelLibro
            key={m.producto.segmento}
            producto={m.producto}
            textos={textos}
            alAbrir={alAbrir}
            indice={`pd-libro-${m.producto.segmento}`}
            nombreVisible={nombreVisible(m)}
            {...(forma.tipo === "LISTA" ? { lineaDeMedidas: lineaDeMedidas(m.producto) } : {})}
          />
        ))}
      </ul>
    </li>
  );
}
