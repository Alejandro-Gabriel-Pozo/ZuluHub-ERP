"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { REGLA_DE_PORCENTAJE_DE_LA_PARTE } from "../../../../../../src/capacidades/experiencia/reglas-de-cantidad";
import { AreaDeTexto } from "../../../componentes/AreaDeTexto";
import { Aviso } from "../../../componentes/Aviso";
import { Boton } from "../../../componentes/Boton.cliente";
import { Campo } from "../../../componentes/Campo";
import { CampoImporte } from "../../../componentes/CampoImporte";
import { CampoNumero } from "../../../componentes/CampoNumero";
import { Casilla } from "../../../componentes/Casilla";
import { OpcionesExcluyentes } from "../../../componentes/OpcionesExcluyentes";
import { Selector } from "../../../componentes/Selector";
import { ProveedorDeEnvioDeFormulario } from "../../../patrones/EnvioDeFormulario.cliente";
import { ErrorDeRespuesta } from "../../../patrones/ErrorDeRespuesta";
import { formatearImporte } from "../../../patrones/formato-fiscal";
import { sinReiniciar } from "../../../patrones/sin-reinicio";
import { Superposicion } from "../../../patrones/Superposicion";
import { Pila } from "../../../primitivas/Pila";
import { Texto } from "../../../primitivas/Texto";
import {
  hayEfectivo,
  mediosParaLaFila,
  sePuedeAgregarUnMedio,
  type FilaDeMedio,
} from "../pago/modelo-de-pago";
import {
  anticipoListo,
  faltanDatosDelCertificado,
  pagoACuentaListo,
  repartoEnPartesIguales,
  resumenDelPago,
  retencionEnBlanco,
  sumaDePorcentajesEnCentesimas,
  TIPOS_DE_RETENCION_PARA_ELEGIR,
  type FilaDeFacturaAbierta,
  type FilaDeReparto,
  type FilaDeRetencion,
  type ModoDeAplicacion,
} from "./modelo-de-cuenta";
import { CUENTA_INICIAL, type ResultadoDeCuenta } from "./resultado-de-cuenta";
import type { TextosDeCuenta } from "./textos-de-cuenta";

export type FacturaAbiertaParaElegir = Readonly<{
  comprobanteId: string;
  /** El nombre ya armado («Factura A 0001-00000123»). */
  nombre: string;
  /** El vencimiento ya con formato; `null` si no tiene. */
  vence: string | null;
  /** Lo que falta pagar, texto decimal canónico. */
  pendiente: string;
}>;

export type PropsDePanelDeCuenta = Readonly<{
  /** «Pagar a cuenta» o «Registrar anticipo»: el pago se aplica a facturas; el anticipo queda como saldo a favor y se reparte por sucursal. */
  tipo: "PAGO" | "ANTICIPO";
  /** La acción del servidor con el proveedor, la clave de este intento y la ruta de la ficha ya ligados (`.bind`): no viajan en el formulario. */
  accion: (previo: ResultadoDeCuenta, datos: FormData) => Promise<ResultadoDeCuenta>;
  /** La fecha de hoy en Argentina (`AAAA-MM-DD`): valor inicial y tope de la fecha. */
  hoy: string;
  /** Las cajas abiertas de la sucursal; con efectivo se elige una. */
  cajas: readonly Readonly<{ cajaId: string; nombre: string }>[];
  /** Las facturas abiertas del proveedor, de la más antigua a la más nueva. */
  facturas: readonly FacturaAbiertaParaElegir[];
  /** Las sucursales entre las que se reparte un anticipo; sin ninguna, el reparto es «Sin sucursal» al 100. */
  sucursales: readonly Readonly<{ id: string; nombre: string }>[];
  textos: TextosDeCuenta;
}>;

const SIN_SUCURSAL = "";

function repartoInicial(cantidad: number): readonly string[] {
  return repartoEnPartesIguales(cantidad);
}

/**
 * El panel de «Pagar a cuenta» y de «Registrar anticipo» de la ficha del proveedor (Compras CP-2c-1; maqueta `pago-a-cuenta-y-retenciones.html`). Un botón abre el panel (hoja lateral en escritorio, pantalla completa en
 * el celular): fecha, cómo se aplica (solo el pago: «La más antigua primero» o «Elegir facturas»), medios con su importe (hasta uno de cada tipo; con efectivo, la caja y el motivo), retenciones (se agregan y se «Quitan»
 * sin tocar el servidor; «Faltan datos del certificado» avisa sin bloquear) y, abajo, lo que se calcula en vivo («Se cancela de la deuda», «Saldo a favor»: una vista previa exacta, el servidor vuelve a hacer la cuenta). El anticipo
 * se reparte por sucursal en partes iguales (el sobrante de centésimas a la primera) y no guarda si no suma 100. «Guardar» queda apagado hasta tener lo necesario y no se vuelve a tocar mientras envía: la clave de este
 * intento (ligada por la página) hace que un doble toque o un reintento sea UN solo pago; si el servidor dice que ya estaba, también es éxito. Mostrar no es autorizar: el servidor decide permisos, caja, alcance y cuentas.
 */
export function PanelDeCuenta({
  tipo,
  accion,
  hoy,
  cajas,
  facturas,
  sucursales,
  textos,
}: PropsDePanelDeCuenta) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [fecha, setFecha] = useState(hoy);
  const [modo, setModo] = useState<ModoDeAplicacion>("ANTIGUA");
  const [filas, setFilas] = useState<readonly FilaDeMedio[]>([{ id: 0, medio: "", importe: "" }]);
  const [siguienteMedio, setSiguienteMedio] = useState(1);
  const [retenciones, setRetenciones] = useState<readonly FilaDeRetencion[]>([]);
  const [siguienteRetencion, setSiguienteRetencion] = useState(1);
  const [elegidas, setElegidas] = useState<
    Readonly<Record<string, Readonly<{ elegida: boolean; importe: string }>>>
  >({});
  const [cajaId, setCajaId] = useState("");
  const [motivoDeCaja, setMotivoDeCaja] = useState("");
  const filasDelReparto = sucursales.length === 0 ? [SIN_SUCURSAL] : sucursales.map((s) => s.id);
  const [reparto, setReparto] = useState<readonly FilaDeReparto[]>(() =>
    filasDelReparto.map((sucursalId, i) => ({
      sucursalId,
      porcentaje: repartoInicial(filasDelReparto.length)[i] ?? "",
    })),
  );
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

  const titulo = tipo === "PAGO" ? textos.pagarACuenta : textos.registrarAnticipo;
  const filasDeFacturas: readonly FilaDeFacturaAbierta[] = facturas.map((f) => ({
    comprobanteId: f.comprobanteId,
    pendiente: f.pendiente,
    elegida: elegidas[f.comprobanteId]?.elegida ?? false,
    importe: elegidas[f.comprobanteId]?.importe ?? "",
  }));
  const escrito = { fecha, filas, retenciones, cajaId, motivoDeCaja };
  const listo =
    tipo === "PAGO"
      ? pagoACuentaListo({ ...escrito, modo, facturas: filasDeFacturas })
      : anticipoListo({ ...escrito, reparto });
  const resumen = resumenDelPago({ modo, filas, retenciones, facturas: filasDeFacturas });
  const conEfectivo = hayEfectivo(filas);
  const cambiarMedio = (id: number, cambio: Partial<Omit<FilaDeMedio, "id">>) => {
    setFilas((actuales) => actuales.map((f) => (f.id === id ? { ...f, ...cambio } : f)));
  };
  const cambiarRetencion = (id: number, cambio: Partial<Omit<FilaDeRetencion, "id">>) => {
    setRetenciones((actuales) => actuales.map((r) => (r.id === id ? { ...r, ...cambio } : r)));
  };
  const cambiarFactura = (id: string, cambio: Partial<{ elegida: boolean; importe: string }>) => {
    setElegidas((actuales) => ({
      ...actuales,
      [id]: { elegida: false, importe: "", ...actuales[id], ...cambio },
    }));
  };
  const cambiarReparto = (i: number, cambio: Partial<FilaDeReparto>) => {
    setReparto((actual) => actual.map((f, j) => (j === i ? { ...f, ...cambio } : f)));
  };
  const sumaDelReparto = sumaDePorcentajesEnCentesimas(reparto);
  const opcionesDeSucursal = [
    ...sucursales.map((s) => ({ valor: s.id, etiqueta: s.nombre })),
    { valor: SIN_SUCURSAL, etiqueta: textos.sinSucursal },
  ];

  return (
    <>
      <Boton
        variante={tipo === "PAGO" ? "primaria" : "secundaria"}
        alTocar={() => {
          setAbierto(true);
        }}
      >
        {titulo}
      </Boton>
      <Superposicion
        abierta={abierto}
        proposito="editar"
        titulo={titulo}
        alCerrar={() => {
          setAbierto(false);
        }}
        cerrable={!enviando}
        etiquetaDeCerrar={textos.cerrar}
      >
        <form action={enviar} onReset={sinReiniciar}>
          <ProveedorDeEnvioDeFormulario value={enviando}>
            <Pila separacion={3}>
              <Campo
                dato="fecha-de-pago-de-compra"
                etiqueta={textos.fecha}
                nombre="fecha"
                tipo="date"
                maximo={hoy}
                valor={fecha}
                alCambiar={setFecha}
              />
              {tipo === "PAGO" ? (
                <>
                  <OpcionesExcluyentes
                    dato="modo-de-aplicacion-del-pago-a-cuenta"
                    nombre="modo"
                    valor={modo}
                    alCambiar={(valor) => {
                      setModo(valor === "ELEGIR" ? "ELEGIR" : "ANTIGUA");
                    }}
                    opciones={[
                      { valor: "ANTIGUA", etiqueta: textos.laMasAntiguaPrimero },
                      { valor: "ELEGIR", etiqueta: textos.elegirFacturas },
                    ]}
                  />
                  {modo === "ELEGIR"
                    ? facturas.map((f) => {
                        const fila = elegidas[f.comprobanteId];
                        return (
                          <Pila key={f.comprobanteId} separacion={2}>
                            <Casilla
                              dato="factura-elegida-del-pago-a-cuenta"
                              etiqueta={`${f.nombre} · ${formatearImporte(f.pendiente)}${f.vence === null ? "" : ` · ${textos.vence} ${f.vence}`}`}
                              marcada={fila?.elegida ?? false}
                              alCambiar={(marcada) => {
                                cambiarFactura(f.comprobanteId, {
                                  elegida: marcada,
                                  ...(marcada && (fila?.importe ?? "") === ""
                                    ? { importe: f.pendiente }
                                    : {}),
                                });
                              }}
                            />
                            {fila?.elegida === true ? (
                              <CampoImporte
                                dato="importe-de-factura-del-pago-a-cuenta"
                                etiqueta={`${textos.importe} · ${f.nombre}`}
                                nombre={`factura:${f.comprobanteId}`}
                                valor={fila.importe}
                                alCambiar={(importe) => {
                                  cambiarFactura(f.comprobanteId, { importe });
                                }}
                              />
                            ) : null}
                          </Pila>
                        );
                      })
                    : null}
                </>
              ) : null}
              {filas.map((fila, i) => (
                <Pila key={fila.id} separacion={2}>
                  <Selector
                    dato="medio-de-pago-de-compra"
                    etiqueta={textos.medio}
                    nombreAccesible={`${textos.medio} ${String(i + 1)}`}
                    nombre="medio"
                    valor={fila.medio}
                    alCambiar={(medio) => {
                      cambiarMedio(fila.id, { medio });
                    }}
                    textoDeElegir={textos.sinElegir}
                    opciones={mediosParaLaFila(filas, fila).map((m) => ({
                      valor: m,
                      etiqueta: textos.medios[m],
                    }))}
                  />
                  <CampoImporte
                    dato="importe-de-medio-de-pago-de-compra"
                    etiqueta={`${textos.importeTransferido} ${String(i + 1)}`}
                    nombre="importe"
                    valor={fila.importe}
                    alCambiar={(importe) => {
                      cambiarMedio(fila.id, { importe });
                    }}
                  />
                  {filas.length > 1 ? (
                    <Boton
                      variante="secundaria"
                      alTocar={() => {
                        setFilas((actuales) => actuales.filter((f) => f.id !== fila.id));
                      }}
                    >
                      {textos.quitar}
                    </Boton>
                  ) : null}
                </Pila>
              ))}
              {sePuedeAgregarUnMedio(filas) ? (
                <Boton
                  variante="secundaria"
                  alTocar={() => {
                    setFilas((actuales) => [
                      ...actuales,
                      { id: siguienteMedio, medio: "", importe: "" },
                    ]);
                    setSiguienteMedio(siguienteMedio + 1);
                  }}
                >
                  {textos.agregarMedio}
                </Boton>
              ) : null}
              {conEfectivo ? (
                <>
                  <Selector
                    dato="caja-de-pago-de-compra"
                    etiqueta={textos.caja}
                    nombre="cajaId"
                    valor={cajaId}
                    alCambiar={setCajaId}
                    textoDeElegir={textos.sinElegir}
                    opciones={cajas.map((c) => ({ valor: c.cajaId, etiqueta: c.nombre }))}
                  />
                  <AreaDeTexto
                    dato="motivo-de-egreso-de-compra"
                    etiqueta={textos.motivo}
                    nombre="motivoDeCaja"
                    valor={motivoDeCaja}
                    alCambiar={setMotivoDeCaja}
                  />
                </>
              ) : null}
              <Texto>{textos.retenciones}</Texto>
              {retenciones.map((r, i) => (
                <Pila key={r.id} separacion={2}>
                  <Selector
                    dato="tipo-de-retencion-del-pago-a-cuenta"
                    etiqueta={textos.tipoDeRetencion}
                    nombreAccesible={`${textos.tipoDeRetencion} ${String(i + 1)}`}
                    nombre={`ret_${String(r.id)}_tipo`}
                    valor={r.tipo}
                    alCambiar={(tipoElegido) => {
                      cambiarRetencion(r.id, { tipo: tipoElegido });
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
                        cambiarRetencion(r.id, { descripcion });
                      }}
                    />
                  ) : null}
                  <CampoImporte
                    dato="importe-de-retencion-del-pago-a-cuenta"
                    etiqueta={`${textos.importe} ${String(i + 1)}`}
                    nombre={`ret_${String(r.id)}_importe`}
                    valor={r.importe}
                    alCambiar={(importe) => {
                      cambiarRetencion(r.id, { importe });
                    }}
                  />
                  <Campo
                    dato="numero-de-certificado-de-retencion"
                    etiqueta={textos.numeroDeCertificado}
                    nombre={`ret_${String(r.id)}_numero`}
                    valor={r.numero}
                    alCambiar={(numero) => {
                      cambiarRetencion(r.id, { numero });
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
                      cambiarRetencion(r.id, { fecha: f });
                    }}
                  />
                  <Campo
                    dato="regimen-de-retencion-del-pago-a-cuenta"
                    etiqueta={textos.regimen}
                    nombre={`ret_${String(r.id)}_regimen`}
                    valor={r.regimen}
                    alCambiar={(regimen) => {
                      cambiarRetencion(r.id, { regimen });
                    }}
                  />
                  <CampoImporte
                    dato="base-de-retencion-del-pago-a-cuenta"
                    etiqueta={textos.base}
                    nombre={`ret_${String(r.id)}_base`}
                    valor={r.base}
                    alCambiar={(base) => {
                      cambiarRetencion(r.id, { base });
                    }}
                  />
                  <CampoNumero
                    dato="alicuota-de-retencion-del-pago-a-cuenta"
                    etiqueta={textos.alicuota}
                    nombre={`ret_${String(r.id)}_alicuota`}
                    valor={r.alicuota}
                    alCambiar={(alicuota) => {
                      cambiarRetencion(r.id, { alicuota });
                    }}
                    regla={REGLA_DE_PORCENTAJE_DE_LA_PARTE}
                  />
                  <Campo
                    dato="referencia-de-retencion-del-pago-a-cuenta"
                    etiqueta={textos.referencia}
                    nombre={`ret_${String(r.id)}_referencia`}
                    valor={r.referencia}
                    alCambiar={(referencia) => {
                      cambiarRetencion(r.id, { referencia });
                    }}
                  />
                  {faltanDatosDelCertificado(r) ? (
                    <Aviso tono="aviso">{textos.faltanDatosDelCertificado}</Aviso>
                  ) : null}
                  <Boton
                    variante="secundaria"
                    alTocar={() => {
                      setRetenciones((actuales) => actuales.filter((x) => x.id !== r.id));
                    }}
                  >
                    {textos.quitar}
                  </Boton>
                </Pila>
              ))}
              <Boton
                variante="secundaria"
                alTocar={() => {
                  setRetenciones((actuales) => [
                    ...actuales,
                    retencionEnBlanco(siguienteRetencion),
                  ]);
                  setSiguienteRetencion(siguienteRetencion + 1);
                }}
              >
                {textos.agregarRetencion}
              </Boton>
              {tipo === "ANTICIPO" ? (
                <Pila separacion={2}>
                  <Texto>{textos.sucursal}</Texto>
                  {reparto.map((fila, i) => (
                    <Pila
                      key={fila.sucursalId === "" ? "sin-sucursal" : fila.sucursalId}
                      separacion={2}
                    >
                      <Selector
                        dato="sucursal-del-reparto-del-anticipo"
                        etiqueta={textos.sucursal}
                        nombreAccesible={`${textos.sucursal} ${String(i + 1)}`}
                        nombre="sucursalId"
                        valor={fila.sucursalId}
                        alCambiar={(sucursalId) => {
                          cambiarReparto(i, { sucursalId });
                        }}
                        opciones={opcionesDeSucursal}
                      />
                      <CampoNumero
                        dato="porcentaje-del-reparto-del-anticipo"
                        etiqueta={`${textos.porcentaje} ${String(i + 1)}`}
                        nombre="porcentaje"
                        valor={fila.porcentaje}
                        alCambiar={(porcentaje) => {
                          cambiarReparto(i, { porcentaje });
                        }}
                        regla={REGLA_DE_PORCENTAJE_DE_LA_PARTE}
                      />
                    </Pila>
                  ))}
                  {sumaDelReparto !== 10_000n ? (
                    <Aviso tono="aviso">{textos.sumaDePorcentajes}</Aviso>
                  ) : null}
                </Pila>
              ) : (
                <Pila separacion={1}>
                  <Texto>
                    {textos.seCancelaDeLaDeuda}: {formatearImporte(resumen.seCancela)}
                  </Texto>
                  {resumen.saldoAFavor === "0.00" ? null : (
                    <Texto>
                      {textos.saldoAFavor}: {formatearImporte(resumen.saldoAFavor)}
                    </Texto>
                  )}
                </Pila>
              )}
              {resultado.estado === "ERROR" ? <ErrorDeRespuesta error={resultado.error} /> : null}
              <Boton
                variante="secundaria"
                alTocar={() => {
                  setAbierto(false);
                }}
              >
                {textos.cancelar}
              </Boton>
              <Boton tipo="submit" enviando={enviando || ruta !== null} deshabilitado={!listo}>
                {textos.guardar}
              </Boton>
            </Pila>
          </ProveedorDeEnvioDeFormulario>
        </form>
      </Superposicion>
    </>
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
