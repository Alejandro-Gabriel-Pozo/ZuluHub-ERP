import type { TextosDePromocion } from "./textos-de-promocion";
import type { ParteDelResumen, RenglonDelResumen } from "./armado-de-la-promocion";
import estilos from "./PantallaDePromocion.module.css";

export type PropsDeResumenDeLaPromocion = Readonly<{
  textos: TextosDePromocion;
  renglones: readonly RenglonDelResumen[];
}>;

/** Lo que un plato lleva además de su nombre: las medidas y las opciones decididas; con la medida sin tocar, «Medida: Sin elegir» en rojo. */
function Detalle({
  parte,
  textos,
}: Readonly<{ parte: ParteDelResumen; textos: TextosDePromocion }>) {
  if (parte.faltaLaMedida) {
    return <span className={estilos["falta"]}>{`${textos.medida}: ${textos.sinElegir}`}</span>;
  }
  return <>{[parte.medidas.join(" o "), ...parte.opciones].filter((x) => x !== "").join(" · ")}</>;
}

/**
 * «Así queda»: lo que lleva la promoción, un renglón por lugar, dicho en frases. Es solo lectura de lo que armó la persona; no decide nada (qué se guarda lo decide el servidor).
 * Un plato con medidas sin tocar sale con «Medida: Sin elegir» y el botón de guardar queda apagado (`sePuedeGuardar`).
 */
export function ResumenDeLaPromocion({ textos, renglones }: PropsDeResumenDeLaPromocion) {
  return (
    <ul className={estilos["lleva"]}>
      {renglones.map((r, i) => (
        <li key={`${String(i)}-${r.titulo}`}>
          <span className={estilos["cantidad"]}>{`${String(r.cantidad)} ×`}</span>
          <span className={estilos["titulo"]}>
            {r.marca === "ELIGE_UNO"
              ? `${r.titulo} · ${textos.eligeUno}`
              : r.marca === "LUGAR_A_ELEGIR"
                ? `${textos.lugarAElegir} · ${textos.eligeUno}`
                : r.titulo}
          </span>
          <span className={estilos["suave"]}>
            {r.marca === "TODA_LA_SECCION" ? textos.todaLaSeccion : null}
            {r.marca === "ELIGE_UNO" || r.marca === "LUGAR_A_ELEGIR"
              ? r.partes.map((p, k) => (
                  <span key={p.nombre}>
                    {k === 0 ? "" : " / "}
                    {p.nombre}
                    {p.medidas.length > 0 || p.opciones.length > 0 || p.faltaLaMedida ? " (" : ""}
                    <Detalle parte={p} textos={textos} />
                    {p.medidas.length > 0 || p.opciones.length > 0 || p.faltaLaMedida ? ")" : ""}
                  </span>
                ))
              : null}
            {r.marca === null && r.partes[0] !== undefined ? (
              <Detalle parte={r.partes[0]} textos={textos} />
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
