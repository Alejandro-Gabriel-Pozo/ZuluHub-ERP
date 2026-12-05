"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { REGLA_DE_PORCENTAJE_DE_LA_PARTE } from "../../../../../../src/capacidades/experiencia/reglas-de-cantidad";
import { AreaDeTexto } from "../../../componentes/AreaDeTexto";
import { Aviso } from "../../../componentes/Aviso";
import { Boton } from "../../../componentes/Boton.cliente";
import { CampoImporte } from "../../../componentes/CampoImporte";
import { CampoNumero } from "../../../componentes/CampoNumero";
import { OpcionesExcluyentes } from "../../../componentes/OpcionesExcluyentes";
import { Selector } from "../../../componentes/Selector";
import { ProveedorDeEnvioDeFormulario } from "../../../patrones/EnvioDeFormulario.cliente";
import { ErrorDeRespuesta } from "../../../patrones/ErrorDeRespuesta";
import { sinReiniciar } from "../../../patrones/sin-reinicio";
import { Superposicion } from "../../../patrones/Superposicion";
import { Pila } from "../../../primitivas/Pila";
import { Texto } from "../../../primitivas/Texto";
import {
  ajusteListo,
  agregarUnaFila,
  esUnaDireccion,
  quitarUnaFila,
  repartoInicial,
  SIN_SUCURSAL,
  type DireccionDelAjusteParaElegir,
  type FilaDelAjuste,
} from "./modelo-de-ajuste-de-saldo";
import { sumaDePorcentajesEnCentesimas } from "./modelo-de-cuenta";
import { CUENTA_INICIAL, type ResultadoDeCuenta } from "./resultado-de-cuenta";
import type { TextosDeSaldos } from "./textos-de-saldos";

export type PropsDeHojaDeAjustarSaldo = Readonly<{
  /** `ajustarElSaldoAccion` con el proveedor, la clave de este intento y la ruta de la ficha ya ligados (`.bind`): no viajan en el formulario. */
  accion: (previo: ResultadoDeCuenta, datos: FormData) => Promise<ResultadoDeCuenta>;
  /** Las sucursales entre las que se puede repartir (las del alcance; con alcance sobre todas, todas las activas). Siempre se ofrece además «Sin sucursal». */
  sucursales: readonly Readonly<{ id: string; nombre: string }>[];
  textos: TextosDeSaldos;
}>;

/**
 * «Ajustar saldo» de la cuenta del proveedor (maqueta `cuenta-corriente-proveedores.html`): un botón abre la ventana con «Debemos más» / «Debemos menos», el importe, el motivo (siempre obligatorio) y el reparto por sucursal (porcentaje
 * a mano, precargado en partes iguales con el sobrante a la primera, que tiene que sumar 100; «Sin sucursal» por defecto). «Registrar ajuste» queda apagado hasta tener todo y no se vuelve a tocar mientras envía: la clave de este intento
 * (ligada por la página) hace que un doble toque o un reintento sea UN solo ajuste; si el servidor dice que ya estaba, también es éxito. Mostrar no es autorizar: el servidor decide permiso, alcance, tope y motivo.
 */
export function HojaDeAjustarSaldo({ accion, sucursales, textos }: PropsDeHojaDeAjustarSaldo) {
  const router = useRouter();
  const [abierta, setAbierta] = useState(false);
  const [direccion, setDireccion] = useState<DireccionDelAjusteParaElegir>("DEBEMOS_MAS");
  const [importe, setImporte] = useState("");
  const [motivo, setMotivo] = useState("");
  const [filas, setFilas] = useState<readonly FilaDelAjuste[]>(repartoInicial);
  const [siguiente, setSiguiente] = useState(1);
  const [resultado, enviar, enviando] = useActionState(accion, CUENTA_INICIAL);
  const ruta = resultado.estado === "HECHO" ? resultado.ruta : null;
  const huboError = resultado.estado === "ERROR";
  useEffect(() => {
    if (ruta !== null) window.location.assign(ruta);
  }, [ruta]);
  useEffect(() => {
    // Un rechazo puede ser porque otra persona ya actuó: la ficha de atrás se vuelve a leer (y la clave del intento se renueva).
    if (huboError) router.refresh();
  }, [huboError, resultado, router]);

  const opciones = [SIN_SUCURSAL, ...sucursales.map((s) => s.id)];
  const opcionesDelSelector = [
    { valor: SIN_SUCURSAL, etiqueta: textos.sinSucursal },
    ...sucursales.map((s) => ({ valor: s.id, etiqueta: s.nombre })),
  ];
  const suma = sumaDePorcentajesEnCentesimas(filas);
  const listo = ajusteListo({ direccion, importe, motivo, filas });
  const cambiarFila = (id: number, cambio: Partial<Omit<FilaDelAjuste, "id">>) => {
    setFilas((actuales) => actuales.map((f) => (f.id === id ? { ...f, ...cambio } : f)));
  };

  return (
    <>
      <Boton
        variante="secundaria"
        alTocar={() => {
          setAbierta(true);
        }}
      >
        {textos.ajustarSaldo}
      </Boton>
      <Superposicion
        abierta={abierta}
        proposito="editar"
        titulo={textos.ajustarSaldo}
        alCerrar={() => {
          setAbierta(false);
        }}
        cerrable={!enviando}
        etiquetaDeCerrar={textos.cerrar}
      >
        <form action={enviar} onReset={sinReiniciar}>
          <ProveedorDeEnvioDeFormulario value={enviando}>
            <Pila separacion={3}>
              <OpcionesExcluyentes
                dato="direccion-del-ajuste-de-saldo"
                nombre="direccion"
                valor={direccion}
                alCambiar={(valor) => {
                  if (esUnaDireccion(valor)) setDireccion(valor);
                }}
                opciones={[
                  { valor: "DEBEMOS_MAS", etiqueta: textos.debemosMas },
                  { valor: "DEBEMOS_MENOS", etiqueta: textos.debemosMenos },
                ]}
              />
              <CampoImporte
                dato="importe-del-ajuste-de-saldo"
                etiqueta={textos.importe}
                nombre="importe"
                valor={importe}
                alCambiar={setImporte}
              />
              <AreaDeTexto
                dato="motivo-del-ajuste-de-saldo"
                etiqueta={textos.motivo}
                nombre="motivo"
                valor={motivo}
                alCambiar={setMotivo}
              />
              <Pila separacion={2}>
                <Texto>{textos.sucursal}</Texto>
                {filas.map((fila, i) => (
                  <Pila key={fila.id} separacion={2}>
                    <Selector
                      dato="sucursal-del-reparto-del-ajuste-de-saldo"
                      etiqueta={textos.sucursal}
                      nombreAccesible={`${textos.sucursal} ${String(i + 1)}`}
                      nombre="sucursalId"
                      valor={fila.sucursalId}
                      alCambiar={(sucursalId) => {
                        cambiarFila(fila.id, { sucursalId });
                      }}
                      opciones={opcionesDelSelector}
                    />
                    <CampoNumero
                      dato="porcentaje-del-reparto-del-ajuste-de-saldo"
                      etiqueta={`${textos.porcentaje} ${String(i + 1)}`}
                      nombre="porcentaje"
                      valor={fila.porcentaje}
                      alCambiar={(porcentaje) => {
                        cambiarFila(fila.id, { porcentaje });
                      }}
                      regla={REGLA_DE_PORCENTAJE_DE_LA_PARTE}
                    />
                    <Boton
                      variante="secundaria"
                      alTocar={() => {
                        setFilas((actuales) => quitarUnaFila(actuales, fila.id, siguiente));
                        setSiguiente(siguiente + 1);
                      }}
                    >
                      {textos.quitar}
                    </Boton>
                  </Pila>
                ))}
                {filas.length < opciones.length ? (
                  <Boton
                    variante="secundaria"
                    alTocar={() => {
                      setFilas((actuales) => agregarUnaFila(actuales, opciones, siguiente));
                      setSiguiente(siguiente + 1);
                    }}
                  >
                    {textos.agregar}
                  </Boton>
                ) : null}
                {suma !== 10_000n ? <Aviso tono="aviso">{textos.sumaDePorcentajes}</Aviso> : null}
              </Pila>
              {resultado.estado === "ERROR" ? <ErrorDeRespuesta error={resultado.error} /> : null}
              <Boton
                variante="secundaria"
                alTocar={() => {
                  setAbierta(false);
                }}
              >
                {textos.cancelar}
              </Boton>
              <Boton tipo="submit" enviando={enviando || ruta !== null} deshabilitado={!listo}>
                {textos.registrarAjuste}
              </Boton>
            </Pila>
          </ProveedorDeEnvioDeFormulario>
        </form>
      </Superposicion>
    </>
  );
}
