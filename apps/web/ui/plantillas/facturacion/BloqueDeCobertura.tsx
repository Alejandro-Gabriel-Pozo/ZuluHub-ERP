import type { CoberturaArmada } from "./modelo-de-cobertura";
import estilos from "./BloqueDeCobertura.module.css";

/**
 * En el detalle de una factura a cuenta: con qué se cubrió (cada renglón es un enlace; lo anulado queda tachado y con su palabra, sin sumar) y cuánto falta. Sin permiso de ver la cuenta llega
 * solo lo que falta (DEC-CCL-058): no hay lista que mostrar.
 */
export function BloqueDeCobertura({ cobertura }: Readonly<{ cobertura: CoberturaArmada }>) {
  return (
    <section aria-labelledby="cobertura" className={estilos["raiz"]}>
      <h2 id="cobertura" className={estilos["titulo"]}>
        {cobertura.titulo}
      </h2>
      {cobertura.cargado === null ? null : (
        <p className={estilos["linea"]}>
          <span>{cobertura.cargado.rotulo}</span>
          <span className={estilos["importe"]}>{cobertura.cargado.importe}</span>
        </p>
      )}
      {cobertura.renglones.length === 0 ? null : (
        <ul className={estilos["lista"]}>
          {cobertura.renglones.map((r) => (
            <li key={r.id}>
              <a href={r.href} className={estilos["renglon"]}>
                <span className={estilos["concepto"]}>
                  {r.fecha} · {r.concepto}
                  {r.anulado === null ? null : ` · ${r.anulado}`}
                </span>
                <span
                  className={r.anulado === null ? estilos["importe"] : estilos["importeAnulado"]}
                >
                  {r.importe}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {cobertura.vacio === null ? null : <p className={estilos["texto"]}>{cobertura.vacio}</p>}
      <p className={estilos["estado"]}>
        <span>{cobertura.estado.rotulo}</span>
        {cobertura.estado.importe === null ? null : (
          <span className={estilos["importe"]}>{cobertura.estado.importe}</span>
        )}
      </p>
    </section>
  );
}
