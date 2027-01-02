"use client";

import { useContext, useEffect, useId, useRef, useState } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { VolverConPalabra } from "../../componentes/VolverConPalabra";
import { AvisoDeEnvio } from "../../patrones/AvisoDeEnvio";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { formatearImporte } from "../../patrones/formato-fiscal";
import estilos from "./Cobrar.module.css";
import { pideConfirmarElNegativo } from "./confirmaciones-de-la-venta";
import type { LineaDeLaVenta } from "../venta/modelo-de-la-cuenta";
import { CamposDeImporte, useImporteAlCargar } from "./ImporteAlCargar.cliente";
import type {
  CargaALaHabitacionDelCobro,
  HabitacionParaElegir,
} from "./modelo-de-cargar-a-la-habitacion";
import type { VentaACuenta } from "./modelo-de-vender-a-cuenta";
import { rotuloDeYaSalio } from "./textos-de-cargar-a-la-habitacion";
import type { TextosDeCobrar } from "./textos-de-cobrar";
import { useEnvioDelPedido, VentaEnCurso } from "./useEnvioDelPedido.cliente";

export type PropsDeHojaDeCargarALaHabitacion = Readonly<{
  /** El total que cotizó el servidor y vio quien vende (es el `totalEsperado`). */
  total: Readonly<{ moneda: string; monto: string }>;
  carga: CargaALaHabitacionDelCobro;
  /** Las líneas de la venta que se carga (vacío en una mesa, que ya las tiene en su cuenta). */
  cuenta: readonly LineaDeLaVenta[];
  textosDelCobro: TextosDeCobrar;
  pedidoDeLaVenta: (
    estadiaId: string,
    confirmaElNegativo: boolean,
  ) => Readonly<Record<string, unknown>> | null;
  alCargada: (venta: VentaACuenta, habitacion: string) => void;
  alVolver: () => void;
  esperaEntreVerificacionesMs?: number | undefined;
}>;

const YA_SALIO = "VENTAS_HABITACION_YA_SALIO";

/**
 * La hoja «Elegí la habitación» (DEC-RES-101): las habitaciones con huésped, con habitación y titular a la vista ANTES de confirmar. La que no permite cargar se muestra igual, apagada y con su aviso
 * (dueño, 25/12/2026). El servidor decide: si el huésped salió o la habitación dejó de permitirlo mientras se confirmaba, no se carga nada y se dice por qué.
 *
 * Idempotencia: la cuenta, el ejemplar y las líneas son los del intento de cobro; un doble toque es UN envío y con el resultado incierto no se puede elegir otra habitación ni volver.
 */
export function HojaDeCargarALaHabitacion({
  total,
  carga,
  cuenta,
  textosDelCobro,
  pedidoDeLaVenta,
  alCargada,
  alVolver,
  esperaEntreVerificacionesMs,
}: PropsDeHojaDeCargarALaHabitacion) {
  const [elegida, setElegida] = useState<HabitacionParaElegir | null>(
    () =>
      carga.habitaciones.find((h) => h.estadiaId === carga.elegidaDeEntrada && h.puedeCargar) ??
      null,
  );
  const importe = useImporteAlCargar(total, cuenta, carga.cambioDeImporte);
  const idDelTitulo = useId();
  const tituloRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    tituloRef.current?.focus();
  }, []);
  const { envio, enviar, inesperado } = useEnvioDelPedido<VentaACuenta>({
    mandar: carga.confirmar,
    textos: {
      sinConexion: textosDelCobro.noSePuedeEnviar,
      verificando: textosDelCobro.verificando,
    },
    esperaEntreVerificacionesMs,
    recordar: {
      operacion: "cargo_a_habitacion",
      rotulo: carga.textos.cargar,
      total: (importe.total ?? total).monto,
    },
  });
  const venta = useContext(VentaEnCurso);
  // Sin confirmar y ya sin reintentos: se puede salir de la venta sin perderlo (DEC-VEN-171).
  const salir = envio.puedeDejarlo && venta !== undefined ? venta.salir : null;
  const congelado =
    envio.enCurso || envio.estado.tipo === "incierto" || envio.estado.tipo === "hecho";
  const cargada = envio.estado.tipo === "hecho" ? envio.estado.valor : null;
  // La habitación que se MANDÓ, no la elegida ahora: tras un rechazo se puede elegir otra y el aviso tiene que seguir nombrando la del envío.
  const [nombre, setNombre] = useState("");
  useEffect(() => {
    if (cargada !== null) alCargada(cargada, nombre);
  }, [cargada, nombre, alCargada]);

  const alConfirmar = () => {
    if (elegida === null) return;
    const pedido = pedidoDeLaVenta(
      elegida.estadiaId,
      pideConfirmarElNegativo(envio.estado.tipo === "rechazado" ? envio.estado.rechazo : null),
    );
    const conImportes = pedido === null ? null : importe.aplicar(pedido);
    if (conImportes === null) return;
    setNombre(elegida.habitacion);
    enviar(conImportes);
  };

  return (
    <section className={estilos["vista"]} data-pie-que-crece="" aria-labelledby={idDelTitulo}>
      <header className={estilos["encabezado"]}>
        <VolverConPalabra
          etiqueta={salir === null ? textosDelCobro.volverAlCobro : textosDelCobro.volver}
          deshabilitado={congelado && salir === null}
          alTocar={salir ?? alVolver}
        />
        <h2 id={idDelTitulo} ref={tituloRef} tabIndex={-1} className={estilos["titulo"]}>
          {carga.textos.elegir}
        </h2>
      </header>
      <div className={estilos["cuerpo"]}>
        <p className={estilos["total"]}>
          <span>{textosDelCobro.total}</span>
          <strong>{importe.total === null ? null : formatearImporte(importe.total.monto)}</strong>
        </p>
        <CamposDeImporte
          campos={importe.campos}
          deshabilitados={congelado}
          noValido={textosDelCobro.importeNoValido}
        />
        {importe.error === null ? null : <ErrorDeRespuesta error={importe.error} />}
        {/* Sin red lo dice la franja de arriba; acá, cuando el teléfono cree tenerla y el servidor no contesta (DEC-PAN-138). */}
        {importe.sinRespuesta && navigator.onLine ? (
          <Aviso tono="aviso">{textosDelCobro.sinConexion}</Aviso>
        ) : null}
        {carga.habitaciones.length === 0 ? (
          <Aviso tono="info">{carga.textos.sinHuespedes}</Aviso>
        ) : (
          carga.habitaciones.map((h) => (
            <Boton
              key={h.estadiaId}
              variante="secundaria"
              ancho="completo"
              presionado={elegida?.estadiaId === h.estadiaId}
              deshabilitado={congelado || !h.puedeCargar}
              motivo={h.puedeCargar ? undefined : carga.textos.sinConsumos}
              alTocar={() => {
                setElegida(h);
              }}
            >
              {`${h.habitacion} · ${h.titular}`}
            </Boton>
          ))
        )}
      </div>
      {/* El rechazo sale en el pie, arriba del botón: con muchas habitaciones, al final de la lista no se vería. */}
      <div className={estilos["pie"]}>
        {envio.estado.tipo !== "rechazado" &&
        inesperado === null &&
        envio.estado.tipo !== "incierto" ? null : (
          // Con letra grande el aviso puede no entrar: se desplaza él, y con el teclado se llega a todo.
          <div
            className={estilos["avisoDelPie"]}
            role="region"
            aria-label={carga.textos.cargar}
            tabIndex={0}
          >
            {envio.estado.tipo === "rechazado" ? (
              <Rechazo error={envio.estado.rechazo} habitacion={nombre} />
            ) : null}
            {inesperado === null ? null : <ErrorDeRespuesta error={inesperado} />}
            <AvisoDeEnvio operacion="cargo_a_habitacion" envio={envio} />
          </div>
        )}
        <Boton
          ancho="completo"
          deshabilitado={elegida === null || importe.total === null || envio.apagado}
          motivo={envio.motivoDelBoton}
          enviando={envio.enCurso}
          textoEnviando={textosDelCobro.enviando}
          alTocar={alConfirmar}
        >
          {carga.textos.cargar}
        </Boton>
      </div>
    </section>
  );
}

/** El de la salida nombra la habitación elegida; el resto, como lo dice el servidor. */
function Rechazo({ error, habitacion }: Readonly<{ error: ErrorPublico; habitacion: string }>) {
  return error.codigo === YA_SALIO ? (
    <Aviso tono="peligro">{rotuloDeYaSalio(habitacion)}</Aviso>
  ) : (
    <ErrorDeRespuesta error={error} />
  );
}
