"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { CodigoFiscal } from "../../../../../../src/capacidades/experiencia/respuesta-fiscal";
import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";
import { AvisoDeCargaAMano } from "../AvisoDeCargaAMano.cliente";
import { tituloDeLoteVencido } from "../AvisoDeLoteVencido.cliente";
import { AreaDeTexto } from "../../../componentes/AreaDeTexto";
import { Boton } from "../../../componentes/Boton.cliente";
import { Campo } from "../../../componentes/Campo";
import { BotonDeEnvio } from "../../../patrones/BotonDeEnvio.cliente";
import {
  FormularioDeAccion,
  type AccionDeFormulario,
} from "../../../patrones/FormularioDeAccion.cliente";
import estilos from "./FormularioDeLote.module.css";

/** El código con que el servidor dice que otra persona cambió el lote. */
const CODIGO_DE_CAMBIO = "FISCAL_VERSION_DESACTUALIZADA" satisfies CodigoFiscal;

export type PropsDeFormularioDeCorregirLote = Readonly<{
  /** La acción de servidor con el artículo, el lote y la VERSIÓN que se vio ya ligados (`bind`): si otra persona lo corrigió antes, no se pisa. */
  accion: AccionDeFormulario;
  /** El lote que se corrige (su código ya resuelto) y su fecha actual `AAAA-MM-DD`. */
  codigo: string;
  venceActual: string;
  /** Adónde lleva «Cancelar» (volver a los lotes del artículo). */
  hrefDeCancelar: string;
  /** Si la persona puede corregir (el servidor igual decide). */
  puedeEnviar: boolean;
  /** Por qué no puede (nombra el permiso que falta, DEC-PAN-138). */
  motivoSinPermiso?: string | undefined;
}>;

/**
 * «Corregir» un lote (maqueta `stock-lotes.html`, FP-STK-16): la fecha de vencimiento, con el motivo (obligatorio, queda en la auditoría con el antes y el después). «Guardar» sale apagado sin fecha, sin motivo o sin el
 * permiso (`lotes.corregir`). Si el servidor rechaza (por ejemplo porque otra persona corrigió el lote mientras tanto) la pantalla se recarga con lo vigente y su versión. La fecha viaja como texto `AAAA-MM-DD`.
 */
export function FormularioDeCorregirLote({
  accion,
  codigo,
  venceActual,
  hrefDeCancelar,
  puedeEnviar,
  motivoSinPermiso,
}: PropsDeFormularioDeCorregirLote) {
  const router = useRouter();
  const [vence, setVence] = useState(venceActual);
  const [detalle, setDetalle] = useState("");
  const [vencido, setVencido] = useState<string | null>(null);
  /** La fecha para la que la persona aceptó el aviso: con otra fecha, o si otra persona cambió el lote, no vale. */
  const confirmadaPara = useRef<string | null>(null);
  // Si la página trae otra fecha vigente (otra persona corrigió el lote), se muestra esa: nunca se pisa algo que no se vio.
  const [vigente, setVigente] = useState(venceActual);
  if (vigente !== venceActual) {
    setVigente(venceActual);
    setVence(venceActual);
  }
  const conRecarga: AccionDeFormulario = async (previo, datos) => {
    if (confirmadaPara.current === datos.get("vence")) datos.set("confirmarVencido", "1");
    const resultado = await accion(previo, datos);
    if (resultado?.error?.codigo === CODIGO_DE_CAMBIO) confirmadaPara.current = null;
    const titulo = tituloDeLoteVencido(resultado?.error);
    setVencido(titulo);
    // Cuando sale bien, Next redirige y el pedido no devuelve valor; si no, se vuelve a pedir el lote (puede haber cambiado de versión). El aviso de vencido no es un rechazo: no recarga.
    if (titulo === null && resultado?.error !== null && resultado !== undefined) router.refresh();
    return resultado;
  };
  return (
    <FormularioDeAccion accion={conRecarga}>
      <div className={estilos["campos"]}>
        <strong className={estilos["nombre"]}>{codigo}</strong>
        <Campo
          dato="vencimiento-de-lote"
          etiqueta={texto({}, "stock.lotes.fecha_de_vencimiento")}
          nombre="vence"
          tipo="date"
          valor={vence}
          alCambiar={setVence}
        />
        <AreaDeTexto
          dato="detalle-de-movimiento-de-stock"
          etiqueta={texto({}, "stock.accion.detalle")}
          nombre="detalle"
          valor={detalle}
          alCambiar={setDetalle}
        />
        {vencido === null ? null : (
          <AvisoDeCargaAMano
            aviso={{ titulo: vencido, confirmacion: "confirmarVencido" }}
            textos={{
              detalleDelAviso: texto({}, "stock.lotes.quedara_vencido"),
              corregirLaFecha: texto({}, "stock.lote_vencido.corregir"),
              confirmar: texto({}, "stock.carga_a_mano.registrar_igual"),
              accesos: [],
            }}
            alConfirmar={() => {
              confirmadaPara.current = vence;
            }}
            campoDeFecha="vence"
            alCerrar={() => {
              setVencido(null);
            }}
          />
        )}
        <div className={estilos["acciones"]}>
          <a className={estilos["secundario"]} href={hrefDeCancelar}>
            {texto({}, "catalogo.accion.cancelar")}
          </a>
          {puedeEnviar && vence !== "" && detalle.trim() !== "" ? (
            <BotonDeEnvio>{texto({}, "catalogo.accion.guardar")}</BotonDeEnvio>
          ) : (
            <Boton deshabilitado motivo={motivoSinPermiso}>
              {texto({}, "catalogo.accion.guardar")}
            </Boton>
          )}
        </div>
      </div>
    </FormularioDeAccion>
  );
}
