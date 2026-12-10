import type { TextosDeVidriera } from "../../../../../src/capacidades/experiencia/vidriera/textos";
import type {
  VistaDeFamilia,
  VistaDeProducto,
} from "../../../../../src/capacidades/experiencia/vidriera/vista";
import { ItemDelLibro } from "./ItemDelLibro";
import estilos from "./PlantillaLibro.module.css";

/**
 * Una familia en el Libro (FAM-2c; SUPUESTO P-2, DEC-CAT-032): el nombre de la familia como título y, debajo, una línea por producto con su nombre dentro de la familia (o el completo si no lo tiene) y SU
 * precio. Cada línea sigue siendo el producto entero: abre su tarjeta y su dirección con el nombre completo. El título nombra la lista, así un nombre corto como «Zero» se lee con su familia.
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
  const idDelTitulo = `pd-libro-familia-${familia.productos[0]?.producto.segmento ?? ""}`;
  return (
    <li className={estilos["familia"]}>
      <h3 id={idDelTitulo} className={estilos["tituloDeLaFamilia"]}>
        {familia.nombre}
      </h3>
      <ul className={estilos["items"]} aria-labelledby={idDelTitulo}>
        {familia.productos.map(({ producto, nombreEnLaFamilia }) => (
          <ItemDelLibro
            key={producto.segmento}
            producto={producto}
            textos={textos}
            alAbrir={alAbrir}
            indice={`pd-libro-${producto.segmento}`}
            {...(nombreEnLaFamilia === null ? {} : { nombreVisible: nombreEnLaFamilia })}
          />
        ))}
      </ul>
    </li>
  );
}
