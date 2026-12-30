"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Insignia } from "../../componentes/Insignia";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { AccionesDeLaMesa } from "./AccionesDeLaMesa.cliente";
import { AgregarEnLaMesa } from "./AgregarEnLaMesa.cliente";
import { EnviosDeLaMesa } from "./EnviosDeLaMesa.cliente";
import { AbrirLaMesa } from "./AbrirLaMesa.cliente";
import { AnularEnLaMesa } from "./AnularEnLaMesa.cliente";
import { ComensalesDeLaCuenta } from "./ComensalesDeLaCuenta.cliente";
import { HojaDeCambiarDeMesa } from "./HojaDeCambiarDeMesa.cliente";
import { ImpresionDelDocumento } from "./ImpresionDelDocumento.cliente";
import { contenidoDeLaCuenta, ImprimirCuenta } from "./ImprimirCuenta.cliente";
import estilos from "./PantallaDeLaMesa.module.css";
import { GruposDeLaCuenta } from "./GruposDeLaCuenta.cliente";
import { ElegirCuentaDeLaDivision } from "./ElegirCuentaDeLaDivision.cliente";
import { UnirODividirLaMesa } from "./UnirODividirLaMesa.cliente";
import { CuentasDeLaMesaDividida } from "./CuentasDeLaMesaDividida.cliente";
import { type PlatoArmado } from "./modelo-de-la-mesa";
import { rutaDeCobrarLaCuenta, rutaDeCobrarLaMesa, rutaDeLaCuentaDeMesa } from "./rutas-del-salon";
import type { PropsDePantallaDeLaMesa } from "./props-de-la-pantalla-de-la-mesa";
import { useAgregarAlPedido } from "./useAgregarAlPedido.cliente";
import { VolverAlSalon } from "./VolverAlSalon.cliente";
import { useAgregarPromocion } from "./useAgregarPromocion.cliente";
import { useCocinaDeLaMesa } from "./useCocinaDeLaMesa.cliente";
import { useCerrarSinConsumo } from "./useCerrarSinConsumo.cliente";
import { useUnaAccionALaVez } from "./useUnaAccionALaVez.cliente";

export type { PropsDePantallaDeLaMesa };

/**
 * La ficha de la mesa (SAL-B, S2; maqueta `salon.html` y `salida.html`): mesa libre → «Tomar pedido»; mesa con una cuenta → los platos agrupados por su estado de comanda, el total, agregar productos (la hoja de la
 * venta rápida), «Sale ahora» / «Sale después» y «Quitar» en lo que no se envió, «Liberar mesa» sin platos y «Cambiar de mesa». Cada acción escribe en el servidor (que decide el permiso, la sucursal y el precio) y la
 * pantalla se recarga con lo que quedó; mientras una acción está en vuelo ninguna otra sale (un doble toque es un solo envío). Repetir no duplica: «Tomar pedido» lleva el id de la cuenta que fijó la página, cada
 * plato el id de su intento (el mismo si se repite lo mismo tras un corte) y el resto es idempotente en el servidor. Sin textos propios: todos llegan resueltos.
 */
export function PantallaDeLaMesa({
  mesaId,
  mesa,
  textos,
  textosDeDividir,
  acciones,
  cuentaNuevaId,
  mesasLibres,
  textosDeImprimir,
  puede,
  rutaDeImpresoras,
  mesasParaUnir,
  largoMaximoDelMotivo,
  capacidad,
  catalogo,
}: PropsDePantallaDeLaMesa) {
  const router = useRouter();
  const { ocupado, error, setError, ejecutar } = useUnaAccionALaVez();
  const elError = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error?.codigo === "SALON_CUENTA_CAMBIO") elError.current?.focus();
  }, [error]);
  const [cambiando, setCambiando] = useState(false);
  const [anulando, setAnulando] = useState<PlatoArmado | null>(null);
  const recargar = () => {
    router.refresh();
  };
  // El error que haya es de la apertura anterior: la hoja nueva empieza sin él.
  const abrirAnular = (plato: PlatoArmado) => {
    setError(null);
    setAnulando(plato);
  };
  // En una mesa dividida se opera sobre la cuenta elegida (DEC-SAL-016): con una sola sin cobrar es esa; con más, ninguna hasta que se toca.
  const [elegida, setElegida] = useState<string | null>(null);
  const sinCobrar = mesa.cuentasHijas.filter((c) => !c.cobrada);
  const sePuedeOperar = catalogo !== null || puede.enviar;
  const hija =
    !sePuedeOperar || sinCobrar.length === 0
      ? null
      : (sinCobrar.find((c) => c.cuentaId === elegida) ??
        (sinCobrar.length === 1 ? sinCobrar[0] : null) ??
        null);
  const cuentaActiva = mesa.cuentaId ?? hija?.cuentaId ?? null;
  const cocina = useCocinaDeLaMesa(cuentaActiva, acciones, ejecutar, recargar);

  const agregar = useAgregarAlPedido(cuentaActiva, acciones.agregar, ejecutar, recargar);
  const promociones = useAgregarPromocion(cuentaActiva, catalogo?.promociones, ejecutar, recargar);
  const enlaceDeImpresoras =
    rutaDeImpresoras === null ? null : <a href={rutaDeImpresoras}>{textos.configurarImpresoras}</a>;
  const sinConsumo = useCerrarSinConsumo({
    accion: puede.cerrarSinConsumo ? acciones.cerrarSinConsumo : null,
    textos,
    ocupado,
    error,
    olvidarElError: () => {
      setError(null);
    },
    ejecutar,
    recargar,
    impresion: {
      textos: textosDeImprimir,
      acciones,
      deshabilitado: !puede.imprimir,
      configurarImpresoras: enlaceDeImpresoras,
    },
  });
  const impresionDeCuentas = {
    imprimirCuenta: acciones.imprimirCuenta,
    textos: { ...textosDeImprimir, sinImpresora: textos.sinImpresoraDeCuenta },
    acciones,
    puede: puede.imprimir,
    configurarImpresoras: enlaceDeImpresoras,
  };
  const delPedido = {
    textos,
    ocupado,
    error,
    largoMaximoDelMotivo,
    puedeEnviar: puede.enviar,
    acciones,
    cocina,
    ejecutar,
    recargar,
  };
  const papel =
    cocina.documento === null ? null : (
      <ImpresionDelDocumento
        key={cocina.documento.clave}
        documento={cocina.documento}
        textos={textosDeImprimir}
        textoDeLaCopia={textos.reimprimir}
        acciones={acciones}
        deshabilitado={!puede.imprimir}
        configurarImpresoras={enlaceDeImpresoras}
      />
    );
  const agregarProductos =
    catalogo === null || cuentaActiva === null ? null : (
      <AgregarEnLaMesa
        titulo={hija === null ? textos.agregar : `${textos.agregar} · ${hija.titulo}`}
        cuentaId={cuentaActiva}
        catalogo={catalogo}
        ocupado={ocupado}
        alAgregar={agregar}
        promociones={promociones}
        rotuloDeNota={textos.notaParaLaCocina}
      />
    );

  return (
    <div className={estilos["raiz"]}>
      <VolverAlSalon />
      {mesa.unida === null ? null : (
        <div className={estilos["cabecera"]}>
          <Insignia tono="info">{mesa.unida}</Insignia>
        </div>
      )}
      {error === null ? null : (
        <div ref={elError} tabIndex={-1}>
          <ErrorDeRespuesta error={error} />
        </div>
      )}
      {sinConsumo.hoja}

      {mesa.modo === "LIBRE" ? (
        <AbrirLaMesa
          textos={textos}
          textosDeCapacidad={capacidad.textos}
          sillas={capacidad.sillas}
          ocupado={ocupado}
          alTomar={(comensales) => {
            void ejecutar(
              acciones.tomarPedido,
              { cuentaId: cuentaNuevaId, mesaId, comensales },
              recargar,
            );
          }}
        />
      ) : null}

      {mesa.modo === "SOLO_LECTURA" && mesa.cuentasHijas.length > 0 ? (
        <CuentasDeLaMesaDividida
          cuentas={mesa.cuentasHijas}
          textos={textosDeDividir}
          puedeCobrar={puede.cobrar}
          enviarAntesDeCobrar={textos.enviarAntesDeCobrar}
          pedirAntesDeCobrar={textos.pedirAntesDeCobrar}
          elegida={hija?.cuentaId ?? null}
          ocupado={ocupado}
          alCobrar={(c) => {
            router.push(rutaDeCobrarLaCuenta(mesaId, c.cuentaId));
          }}
          imprimir={(c) => (
            <ImprimirCuenta
              key={contenidoDeLaCuenta(c.platos)}
              cuentaId={c.cuentaId}
              rotulo={textos.imprimirCuenta}
              impresion={impresionDeCuentas}
            />
          )}
        />
      ) : null}

      {mesa.cuentaDeLaDivision === null ? null : (
        <ImprimirCuenta
          key={mesa.cuentasHijas
            .map((c) => `${c.cuentaId}:${String(c.cobrada)}:${contenidoDeLaCuenta(c.platos)}`)
            .join("/")}
          cuentaId={mesa.cuentaDeLaDivision}
          rotulo={textos.todaLaMesa}
          impresion={impresionDeCuentas}
        />
      )}

      {sePuedeOperar && sinCobrar.length > 0 ? (
        <>
          {/* Sin cuenta elegida todavía no hay catálogo: el título dice para qué son los botones. */}
          {hija === null && catalogo !== null ? (
            <h3 className={estilos["subtitulo"]}>{textos.agregar}</h3>
          ) : null}
          <ElegirCuentaDeLaDivision
            cuentas={sinCobrar}
            elegida={hija?.cuentaId ?? null}
            ocupado={ocupado}
            alElegir={(cuentaId) => {
              setError(null);
              setElegida(cuentaId);
            }}
          />
          {papel}
          {hija === null ? null : (
            <GruposDeLaCuenta
              key={hija.cuentaId}
              {...delPedido}
              cuentaId={hija.cuentaId}
              grupos={hija.grupos}
              alAnular={abrirAnular}
            />
          )}
          {hija === null
            ? null
            : sinConsumo.boton(
                hija.cuentaId,
                hija.grupos.flatMap((g) => g.platos),
              )}
          {agregarProductos}
        </>
      ) : null}

      {mesa.modo === "CON_CUENTA" ? (
        <>
          <ComensalesDeLaCuenta
            key={capacidad.ocupacion?.version ?? 0}
            textos={capacidad.textos}
            ocupacion={capacidad.ocupacion}
            sillasDeLaMesa={capacidad.sillas}
            ocupado={ocupado}
            alGuardar={(comensales, versionEsperada) => {
              if (mesa.cuentaId === null) return;
              void ejecutar(
                acciones.corregirComensales,
                {
                  cuentaId: mesa.cuentaId,
                  comensales,
                  ...(versionEsperada === null ? {} : { versionEsperada }),
                },
                recargar,
              );
            }}
          />
          {mesa.sinPlatos ? <p>{textos.sinPedido}</p> : null}
          {papel}
          {cuentaActiva === null ? null : (
            <GruposDeLaCuenta
              {...delPedido}
              cuentaId={cuentaActiva}
              grupos={mesa.grupos}
              alAnular={abrirAnular}
            />
          )}
          {mesa.total === null ? null : (
            <p className={estilos["total"]} data-total-de-la-cuenta>
              <span>{textos.total}</span>
              <strong>{mesa.total}</strong>
            </p>
          )}
          {puede.reimprimir && mesa.envios.length > 0 ? (
            <EnviosDeLaMesa
              envios={mesa.envios}
              textos={textos}
              ocupado={ocupado}
              alCopiar={(e) => {
                cocina.copiar(e.envioId, e.titulo);
              }}
            />
          ) : null}
          <AccionesDeLaMesa
            textos={textos}
            ocupado={ocupado}
            puedeCobrar={puede.cobrar}
            cobrarApagado={
              mesa.hayParaEnviar || mesa.hayEnEspera || mesa.sinPlatos || mesa.totalACobrar === null
            }
            faltaEnviar={mesa.hayParaEnviar}
            faltaPedir={mesa.hayEnEspera}
            cuentaId={mesa.cuentaId}
            alCobrar={() => {
              router.push(rutaDeCobrarLaMesa(mesaId));
            }}
            sinPlatos={mesa.sinPlatos}
            alLiberar={() => {
              if (mesa.cuentaId === null) return;
              void ejecutar(acciones.liberar, { cuentaId: mesa.cuentaId }, recargar);
            }}
            puedeCambiarDeMesa={mesasLibres !== null}
            alCambiarDeMesa={() => {
              setCambiando(true);
            }}
          />
          <UnirODividirLaMesa
            mesa={mesa}
            textos={textos}
            textosDeDividir={textosDeDividir}
            puede={puede}
            mesasParaUnir={mesasParaUnir}
            capacidad={capacidad}
            ocupado={ocupado}
            error={error}
            acciones={acciones}
            ejecutar={ejecutar}
            alUnida={(destino) => {
              router.push(rutaDeLaCuentaDeMesa(destino.mesaId));
            }}
            alDividida={recargar}
          />
          {mesa.cuentaId === null || mesa.sinPlatos ? null : (
            <ImprimirCuenta
              key={contenidoDeLaCuenta(mesa.grupos.flatMap((g) => g.platos))}
              cuentaId={mesa.cuentaId}
              rotulo={textos.imprimirCuenta}
              impresion={impresionDeCuentas}
            />
          )}
          {sinConsumo.boton(
            mesa.cuentaId,
            mesa.grupos.flatMap((g) => g.platos),
          )}
          {agregarProductos}
        </>
      ) : null}

      {anulando === null ? null : (
        <AnularEnLaMesa
          plato={anulando}
          textos={textos}
          largoMaximoDelMotivo={largoMaximoDelMotivo}
          ocupado={ocupado}
          error={error}
          anular={cocina.anular}
          alCerrar={() => {
            setAnulando(null);
          }}
        />
      )}

      <HojaDeCambiarDeMesa
        abierta={cambiando && mesasLibres !== null}
        mesasLibres={mesasLibres}
        textos={textos}
        ocupado={ocupado}
        alCerrar={() => {
          setCambiando(false);
        }}
        alElegir={(destino) => {
          if (mesa.cuentaId === null) return;
          void ejecutar(
            acciones.cambiarDeMesa,
            { cuentaId: mesa.cuentaId, mesaDestinoId: destino.id },
            () => {
              setCambiando(false);
              router.push(rutaDeLaCuentaDeMesa(destino.id));
            },
          );
        }}
      />
    </div>
  );
}
