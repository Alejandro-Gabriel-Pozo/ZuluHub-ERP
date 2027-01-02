"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { CampoDeDocumento } from "../../componentes/CampoDeDocumento";
import { Selector } from "../../componentes/Selector";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { ProveedorDeEnvioDeFormulario } from "../../patrones/EnvioDeFormulario.cliente";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { sinReiniciar } from "../../patrones/sin-reinicio";
import { Pila } from "../../primitivas/Pila";
import estilos from "./CargarReserva.module.css";
import type { FormularioDeReservaArmado } from "./modelo-de-cargar-reserva";
import { decidirElAviso, type PedidoDelAviso } from "./modelo-del-aviso-de-huesped";
import type { ConsultarElConsejo } from "./modelo-del-consejo";
import reservas from "./Reservas.module.css";
import {
  cambiarCampo,
  sePuedeGuardar,
  tarjetaNueva,
  tipoParaElFormato,
  type CampoDeLaTarjeta,
  type Tarjeta,
} from "./tarjetas-de-cargar-reserva";
import { TarjetaDeHabitacion } from "./TarjetaDeHabitacion.cliente";

const SIN_ERROR = { error: null } as const;

/**
 * «Cargar reserva» (maqueta v1, DEC-RES-043): el huésped se escribe UNA vez, cada habitación es una tarjeta, «Agregar habitación» suma otra (hasta el tope que fija el servidor), y «Guardar» crea
 * UNA reserva con todas, todo o nada. El id de la reserva y el de cada estadía los fijó la página (ligados a la acción): un doble clic o un reintento son una sola reserva. «Guardar» se ofrece
 * cuando están el titular y cada tarjeta completa (solo una ayuda: el servidor vuelve a validar todo). Si el servidor rechaza, el error sale arriba y queda lo escrito; si sale bien, vuelve al Calendario.
 */
export function FormularioDeCargarReserva({
  formulario,
  accion,
  avisarSiYaSeAlojo,
  consultarElConsejo,
}: Readonly<{
  formulario: FormularioDeReservaArmado;
  accion: AccionDeFormulario;
  /** La consulta del aviso «ya se alojó antes» (DEC-RES-045): un sí o un no; el servidor decide con la empresa de la sesión. */
  avisarSiYaSeAlojo: (pedido: PedidoDelAviso) => Promise<boolean>;
  consultarElConsejo?: ConsultarElConsejo | undefined;
}>) {
  const { textos, habitaciones, hoy, maximoDeHabitaciones } = formulario;
  const router = useRouter();
  const [resultado, enviar, enviando] = useActionState(accion, SIN_ERROR);
  const [titular, setTitular] = useState("");
  const [telefono, setTelefono] = useState("");
  const [email, setEmail] = useState("");
  const [tipoDeDocumento, setTipoDeDocumento] = useState("");
  const [numeroDeDocumento, setNumeroDeDocumento] = useState("");
  const [nota, setNota] = useState("");
  const [proxima, setProxima] = useState(2);
  const [tarjetas, setTarjetas] = useState<readonly Tarjeta[]>(() => [
    tarjetaNueva(1, hoy, habitaciones),
  ]);
  const [pedirFoco, setPedirFoco] = useState(0);
  const [yaSeAlojo, setYaSeAlojo] = useState(false);
  // Lo último que se consultó y cuál consulta es la vigente (una respuesta vieja no pisa a una más nueva).
  const ultimaClave = useRef("");
  const consultaVigente = useRef(0);
  const agregar = useRef<HTMLDivElement>(null);

  // La acción devuelve un resultado nuevo en cada envío: uno distinto del inicial y sin error es que quedó guardada.
  const guardada = resultado !== SIN_ERROR && resultado.error === null;
  useEffect(() => {
    if (guardada) router.push(formulario.rutaDelCalendario);
  }, [guardada, router, formulario.rutaDelCalendario]);
  // Al quitar una tarjeta el botón que se tocó desaparece: el foco pasa a «Agregar habitación» (o a «Guardar» si ya no hay).
  useEffect(() => {
    if (pedirFoco > 0) agregar.current?.querySelector("button")?.focus();
  }, [pedirFoco]);

  const cambiar = (clave: number, campo: CampoDeLaTarjeta, valor: string): void => {
    setTarjetas((previas) =>
      previas.map((t) => (t.clave === clave ? cambiarCampo(t, campo, valor, habitaciones) : t)),
    );
  };
  // El aviso es una ayuda a demanda: se consulta al salir del documento, del teléfono o del correo, y solo si lo escrito cambió desde la última consulta. Un fallo se ignora en silencio.
  const alSalirDeUnCampoDelHuesped = (): void => {
    const decision = decidirElAviso(
      {
        documentoTipo: tipoDeDocumento,
        documentoNumero: numeroDeDocumento,
        telefono,
        email,
      },
      ultimaClave.current,
    );
    if (decision.accion === "NADA") return;
    const mia = ++consultaVigente.current;
    if (decision.accion === "OCULTAR") {
      ultimaClave.current = "";
      setYaSeAlojo(false);
      return;
    }
    ultimaClave.current = decision.clave;
    avisarSiYaSeAlojo(decision.pedido).then(
      (respuesta) => {
        if (mia === consultaVigente.current) setYaSeAlojo(respuesta);
      },
      () => {
        if (mia !== consultaVigente.current) return;
        ultimaClave.current = "";
        setYaSeAlojo(false);
      },
    );
  };
  const completo = sePuedeGuardar(titular, tarjetas, habitaciones, maximoDeHabitaciones);

  return (
    <form action={enviar} onReset={sinReiniciar}>
      <ProveedorDeEnvioDeFormulario value={enviando}>
        <Pila separacion={4}>
          {resultado.error === null ? null : <ErrorDeRespuesta error={resultado.error} />}
          <fieldset className={reservas["grupo"]}>
            <legend className={reservas["leyenda"]}>{textos.huesped}</legend>
            <Campo
              dato="titular-de-la-estadia"
              etiqueta={textos.titular}
              nombre="titular"
              valor={titular}
              alCambiar={setTitular}
              autoComplete="off"
            />
            <div className={reservas["dos"]}>
              <Campo
                dato="telefono-de-la-estadia"
                etiqueta={textos.telefono}
                nombre="telefono"
                inputMode="tel"
                autoComplete="off"
                valor={telefono}
                alCambiar={setTelefono}
                alSalir={alSalirDeUnCampoDelHuesped}
              />
              <Campo
                dato="email-de-la-estadia"
                etiqueta={textos.email}
                nombre="email"
                inputMode="email"
                autoComplete="off"
                valor={email}
                alCambiar={setEmail}
                alSalir={alSalirDeUnCampoDelHuesped}
              />
            </div>
            <div className={reservas["dos"]}>
              <Selector
                dato="tipo-de-documento-de-la-estadia"
                etiqueta={textos.tipoDeDocumento}
                nombre="documentoTipo"
                valor={tipoDeDocumento}
                alCambiar={setTipoDeDocumento}
                opciones={formulario.tiposDeDocumento}
                textoDeElegir={textos.sinElegir}
              />
              <CampoDeDocumento
                dato="numero-de-documento-de-la-estadia"
                etiqueta={textos.numeroDeDocumento}
                nombre="documentoNumero"
                tipo={tipoParaElFormato(tipoDeDocumento)}
                valor={numeroDeDocumento}
                alCambiar={setNumeroDeDocumento}
                alSalir={alSalirDeUnCampoDelHuesped}
              />
            </div>
            {yaSeAlojo ? <Aviso tono="aviso">{textos.huespedYaSeAlojo}</Aviso> : null}
          </fieldset>
          <fieldset className={reservas["grupo"]}>
            <legend className={reservas["leyenda"]}>{textos.habitaciones}</legend>
            {tarjetas.map((tarjeta, posicion) => (
              <TarjetaDeHabitacion
                key={tarjeta.clave}
                tarjeta={tarjeta}
                posicion={posicion}
                habitaciones={habitaciones}
                textos={textos}
                hoy={hoy}
                conQuitar={tarjetas.length > 1}
                consultarElConsejo={consultarElConsejo}
                otras={tarjetas.filter((t) => t.clave !== tarjeta.clave)}
                alElegir={(o) => {
                  cambiar(tarjeta.clave, "habitacionId", o.habitacionId);
                  cambiar(tarjeta.clave, "armadoId", o.armadoId);
                }}
                alCambiar={(campo, valor) => cambiar(tarjeta.clave, campo, valor)}
                alQuitar={() => {
                  setTarjetas((previas) => previas.filter((t) => t.clave !== tarjeta.clave));
                  setPedirFoco((n) => n + 1);
                }}
              />
            ))}
            <div ref={agregar} className={estilos["agregar"]}>
              {tarjetas.length >= maximoDeHabitaciones ? null : (
                <Boton
                  variante="secundaria"
                  alTocar={() => {
                    setTarjetas((previas) => [
                      ...previas,
                      tarjetaNueva(proxima, hoy, habitaciones),
                    ]);
                    setProxima((n) => n + 1);
                  }}
                >
                  {textos.agregar}
                </Boton>
              )}
            </div>
          </fieldset>
          <Campo
            dato="nota-de-la-reserva"
            etiqueta={textos.nota}
            nombre="nota"
            valor={nota}
            alCambiar={setNota}
            autoComplete="off"
          />
          <div className={estilos["acciones"]}>
            <Boton
              variante="secundaria"
              deshabilitado={enviando}
              alTocar={() => router.push(formulario.rutaDelCalendario)}
            >
              {textos.cancelar}
            </Boton>
            {completo ? (
              <BotonDeEnvio>{textos.guardar}</BotonDeEnvio>
            ) : (
              <Boton deshabilitado>{textos.guardar}</Boton>
            )}
          </div>
        </Pila>
      </ProveedorDeEnvioDeFormulario>
    </form>
  );
}
