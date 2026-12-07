"use client";

import { REGLA_DE_PORCENTAJE_DE_LA_PARTE } from "../../../../../../src/capacidades/experiencia/reglas-de-cantidad";
import { Aviso } from "../../../componentes/Aviso";
import { Boton } from "../../../componentes/Boton.cliente";
import { Campo } from "../../../componentes/Campo";
import { CampoImporte } from "../../../componentes/CampoImporte";
import { CampoNumero } from "../../../componentes/CampoNumero";
import { Selector } from "../../../componentes/Selector";
import { Pila } from "../../../primitivas/Pila";
import {
  faltanDatosDelCertificado,
  TIPOS_DE_RETENCION_PARA_ELEGIR,
  type FilaDeRetencion,
} from "./modelo-de-cuenta";
import type { TextosDeCuenta } from "./textos-de-cuenta";

export type PropsDeFilaDeRetencionDelPanel = Readonly<{
  r: FilaDeRetencion;
  /** La posición de la fila (desde 0): solo para el nombre accesible de los campos repetidos. */
  i: number;
  hoy: string;
  textos: TextosDeCuenta;
  cambiar: (cambio: Partial<Omit<FilaDeRetencion, "id">>) => void;
  /** «Quitar»: saca la fila del panel; no llama al servidor (la retención todavía no se guardó). */
  quitar: () => void;
}>;

/**
 * Una retención del panel de la cuenta del proveedor (CP-2c-1): tipo (con la descripción si es «Otra»), importe y los datos del certificado, que viajan como `ret_<fila>_<campo>`. «Faltan datos del certificado» avisa y no
 * bloquea. Vive aparte del panel para que ninguno de los dos pase del tamaño.
 */
export function FilaDeRetencionDelPanel({
  r,
  i,
  hoy,
  textos,
  cambiar,
  quitar,
}: PropsDeFilaDeRetencionDelPanel) {
  return (
    <Pila separacion={2}>
      <Selector
        dato="tipo-de-retencion-del-pago-a-cuenta"
        etiqueta={textos.tipoDeRetencion}
        nombreAccesible={`${textos.tipoDeRetencion} ${String(i + 1)}`}
        nombre={`ret_${String(r.id)}_tipo`}
        valor={r.tipo}
        alCambiar={(tipoElegido) => {
          cambiar({ tipo: tipoElegido });
        }}
        textoDeElegir={textos.sinElegir}
        opciones={TIPOS_DE_RETENCION_PARA_ELEGIR.map((t) => ({
          valor: t,
          etiqueta: etiquetaDelTipo(t, textos),
        }))}
      />
      {r.tipo === "OTRA" ? (
        <Campo
          dato="descripcion-de-retencion-del-pago-a-cuenta"
          etiqueta={textos.descripcion}
          nombre={`ret_${String(r.id)}_descripcion`}
          valor={r.descripcion}
          alCambiar={(descripcion) => {
            cambiar({ descripcion });
          }}
        />
      ) : null}
      <CampoImporte
        dato="importe-de-retencion-del-pago-a-cuenta"
        etiqueta={`${textos.importe} ${String(i + 1)}`}
        nombre={`ret_${String(r.id)}_importe`}
        valor={r.importe}
        alCambiar={(importe) => {
          cambiar({ importe });
        }}
      />
      <Campo
        dato="numero-de-certificado-de-retencion"
        etiqueta={textos.numeroDeCertificado}
        nombre={`ret_${String(r.id)}_numero`}
        valor={r.numero}
        alCambiar={(numero) => {
          cambiar({ numero });
        }}
      />
      <Campo
        dato="fecha-de-certificado-de-retencion"
        etiqueta={textos.fechaDelCertificado}
        nombre={`ret_${String(r.id)}_fecha`}
        tipo="date"
        maximo={hoy}
        valor={r.fecha}
        alCambiar={(f) => {
          cambiar({ fecha: f });
        }}
      />
      <Campo
        dato="regimen-de-retencion-del-pago-a-cuenta"
        etiqueta={textos.regimen}
        nombre={`ret_${String(r.id)}_regimen`}
        valor={r.regimen}
        alCambiar={(regimen) => {
          cambiar({ regimen });
        }}
      />
      <CampoImporte
        dato="base-de-retencion-del-pago-a-cuenta"
        etiqueta={textos.base}
        nombre={`ret_${String(r.id)}_base`}
        valor={r.base}
        alCambiar={(base) => {
          cambiar({ base });
        }}
      />
      <CampoNumero
        dato="alicuota-de-retencion-del-pago-a-cuenta"
        etiqueta={textos.alicuota}
        nombre={`ret_${String(r.id)}_alicuota`}
        valor={r.alicuota}
        alCambiar={(alicuota) => {
          cambiar({ alicuota });
        }}
        regla={REGLA_DE_PORCENTAJE_DE_LA_PARTE}
      />
      <Campo
        dato="referencia-de-retencion-del-pago-a-cuenta"
        etiqueta={textos.referencia}
        nombre={`ret_${String(r.id)}_referencia`}
        valor={r.referencia}
        alCambiar={(referencia) => {
          cambiar({ referencia });
        }}
      />
      {faltanDatosDelCertificado(r) ? (
        <Aviso tono="aviso">{textos.faltanDatosDelCertificado}</Aviso>
      ) : null}
      <Boton
        variante="secundaria"
        alTocar={() => {
          quitar();
        }}
      >
        {textos.quitar}
      </Boton>
    </Pila>
  );
}

function etiquetaDelTipo(tipo: (typeof TIPOS_DE_RETENCION_PARA_ELEGIR)[number], t: TextosDeCuenta) {
  switch (tipo) {
    case "GANANCIAS":
      return t.ganancias;
    case "IVA":
      return t.iva;
    case "INGRESOS_BRUTOS":
      return t.ingresosBrutos;
    case "SUSS":
      return t.suss;
    case "OTRA":
      return t.otra;
  }
}
