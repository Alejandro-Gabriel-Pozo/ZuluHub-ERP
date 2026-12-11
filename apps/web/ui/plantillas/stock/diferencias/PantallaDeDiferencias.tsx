import { Insignia } from "../../../componentes/Insignia";
import { SelectorDeDeposito } from "../lectura/SelectorDeDeposito";
import { FormularioDeDiferencias } from "./FormularioDeDiferencias.cliente";
import type { VistaDeDiferencias } from "./modelo-de-diferencias";
import estilos from "./PantallaDeDiferencias.module.css";

export type PropsDePantallaDeDiferencias = Readonly<{
  vista: VistaDeDiferencias;
  textos: Readonly<{
    depositos: string;
    desde: string;
    hasta: string;
    aplicar: string;
    aviso: string;
    limite: string;
    articulos: string;
    faltanConteos: string;
    porcentaje: string;
    sinConsumo: string;
    valor: string;
    sinCosto: string;
    estable: string;
  }>;
}>;

/**
 * «Diferencias observadas» (PR-STK-OBS; DEC-STK-022 y DEC-STK-023): el selector de depósitos, el período, el límite honesto de lo que se ve y una tarjeta por depósito e ingrediente con sus
 * períodos entre conteos. Es para mirar: no guarda nada, no cambia costos ni recetas y no dice por qué faltó. Los textos llegan resueltos.
 */
export function PantallaDeDiferencias({ vista, textos }: PropsDePantallaDeDiferencias) {
  return (
    <div className={estilos["raiz"]}>
      <SelectorDeDeposito rotulo={textos.depositos} opciones={vista.opciones} />
      <FormularioDeDiferencias
        key={`${vista.desde}-${vista.hasta}`}
        accion={vista.accion}
        desde={vista.desde}
        hasta={vista.hasta}
        textos={{ desde: textos.desde, hasta: textos.hasta, aplicar: textos.aplicar }}
      />
      <p className={estilos["aviso"]}>{textos.aviso}</p>
      <p className={estilos["aviso"]}>{textos.limite}</p>
      <ul className={estilos["lista"]} aria-label={textos.articulos}>
        {vista.filas.map((fila) => (
          <li key={fila.id} className={estilos["tarjeta"]}>
            <div className={estilos["encabezado"]}>
              <strong className={estilos["titulo"]}>{fila.nombre}</strong>
              {fila.deposito === null ? null : (
                <span className={estilos["deposito"]}>{fila.deposito}</span>
              )}
              {fila.estable ? <Insignia tono="neutro">{textos.estable}</Insignia> : null}
            </div>
            {fila.sinDatoSuficiente ? (
              <p className={estilos["suave"]}>{textos.faltanConteos}</p>
            ) : (
              <ol className={estilos["periodos"]}>
                {fila.periodos.map((p) => (
                  <li key={p.id} className={estilos["periodo"]}>
                    <span className={estilos["fechas-del-periodo"]}>
                      {p.fechas} ·{" "}
                      {p.intervaloDistinto ? (
                        <Insignia tono="aviso">{p.duracion}</Insignia>
                      ) : (
                        p.duracion
                      )}
                    </span>
                    <dl className={estilos["datos"]}>
                      <div>
                        <dt>{p.sentido}</dt>
                        <dd>{p.cantidad}</dd>
                      </div>
                      {p.porcentaje === null ? null : (
                        <div>
                          <dt>{textos.porcentaje}</dt>
                          <dd>{p.porcentaje}</dd>
                        </div>
                      )}
                      <div>
                        <dt>{textos.valor}</dt>
                        <dd>{p.valor ?? textos.sinCosto}</dd>
                      </div>
                    </dl>
                    {p.sinConsumoParaComparar ? (
                      <span className={estilos["suave"]}>{textos.sinConsumo}</span>
                    ) : null}
                    {p.porDia === null ? null : (
                      <span className={estilos["suave"]}>{p.porDia}</span>
                    )}
                    {p.marcas.length === 0 ? null : (
                      <ul className={estilos["marcas"]}>
                        {p.marcas.map((m) => (
                          <li key={m}>{m}</li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ol>
            )}
            {fila.recetaReal === null ? null : <span>{fila.recetaReal}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
