import type { TextosDeVidriera } from "../../../../../src/capacidades/experiencia/vidriera/textos";
import type {
  VistaDeFamilia,
  VistaDeProducto,
} from "../../../../../src/capacidades/experiencia/vidriera/vista";
import { ItemDelLibro } from "./ItemDelLibro";
import estilos from "./PlantillaLibro.module.css";

/**
 * Una familia en el Libro (FAM-2c; SUPUESTO P-2, DEC-CAT-032). Con precios distintos: el nombre de la familia como título y, debajo, una línea por producto con su nombre dentro de la familia (o el
 * completo si no lo tiene) y SU precio. Con un solo precio (`precioUnico`, FAM-2d, DEC-CAT-033): el título lleva el precio UNA vez y debajo van los nombres, sin repetirlo. En los dos casos cada línea sigue
 * siendo el producto entero: abre su tarjeta y su dirección con el nombre completo. El título nombra la lista, así un nombre corto como «Zero» se lee con su familia.
 */
export function FamiliaDelLibro({
  familia,
  textos,
  alAbrir,
}: Readonly<{
  familia: VistaDeFamilia;
  textos: TextosDeVidriera;
  alAbrir: (producto: VistaDeProducto) => void;
}>) {
  const base = `pd-libro-familia-${familia.productos[0]?.producto.segmento ?? ""}`;
  const idDelTitulo = base;
  const idDelPrecio = `${base}-p`;
  const conPrecioUnico = familia.precioUnico !== null;
  return (
    <li className={estilos["familia"]}>
      {conPrecioUnico ? (
        <div className={estilos["cabeceraDeLaFamilia"]}>
          <h3 id={idDelTitulo} className={estilos["tituloDeLaFamilia"]}>
            {familia.nombre}
          </h3>
          <p id={idDelPrecio} className={estilos["precio"]}>
            {familia.precioUnico}
          </p>
        </div>
      ) : (
        <h3 id={idDelTitulo} className={estilos["tituloDeLaFamilia"]}>
          {familia.nombre}
        </h3>
      )}
      <ul
        className={estilos["items"]}
        aria-labelledby={idDelTitulo}
        {...(conPrecioUnico ? { "aria-describedby": idDelPrecio } : {})}
      >
        {familia.productos.map(({ producto, nombreEnLaFamilia }) => (
          <ItemDelLibro
            key={producto.segmento}
            producto={producto}
            textos={textos}
            alAbrir={alAbrir}
            indice={`pd-libro-${producto.segmento}`}
            sinPrecio={conPrecioUnico}
            {...(nombreEnLaFamilia === null ? {} : { nombreVisible: nombreEnLaFamilia })}
          />
        ))}
      </ul>
    </li>
  );
}
