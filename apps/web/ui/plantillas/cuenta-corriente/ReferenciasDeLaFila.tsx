import type { ReferenciasArmadas, Vinculo } from "./modelo-de-referencias";
import estilos from "./CuentaCorriente.module.css";

/** El nombre del documento: enlace solo si el servidor dijo que la persona puede ir; si no, texto. */
export function VinculoADocumento({ vinculo }: Readonly<{ vinculo: Vinculo }>) {
  return vinculo.href === null ? (
    <span>{vinculo.texto}</span>
  ) : (
    <a className={estilos["referencia"]} href={vinculo.href}>
      {vinculo.texto}
    </a>
  );
}

/** De qué es el movimiento, qué cubrió (un renglón por documento; lo deshecho, tachado y dicho) y qué quedó a favor. */
export function ReferenciasDeLaFila({
  referencias,
}: Readonly<{ referencias: ReferenciasArmadas }>) {
  return (
    <>
      {referencias.documento === null ? null : (
        <VinculoADocumento vinculo={referencias.documento} />
      )}
      {referencias.rotuloDeCubre === null ? null : (
        <>
          <span className={estilos["rotuloDeReferencias"]}>{referencias.rotuloDeCubre}</span>
          <ul className={estilos["referencias"]}>
            {referencias.cubre.map((c) => (
              <li key={c.vinculo.id}>
                <VinculoADocumento vinculo={c.vinculo} />{" "}
                <span className={c.anulado === null ? estilos["cifra"] : estilos["tachado"]}>
                  {c.importe}
                </span>
                {c.anulado === null ? null : <span> · {c.anulado}</span>}
              </li>
            ))}
          </ul>
        </>
      )}
      {referencias.quedoAFavor === null ? null : (
        <span className={estilos["rotuloDeReferencias"]}>{referencias.quedoAFavor}</span>
      )}
    </>
  );
}
