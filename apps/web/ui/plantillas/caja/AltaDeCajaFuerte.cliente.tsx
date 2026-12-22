"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { CuerpoDeFormularioDeCaja } from "./CuerpoDeFormularioDeCaja";
import type { AccionDeCajaFuerte } from "./modelo-de-caja-fuerte";
import { useEnvioDeCaja } from "./useEnvioDeCaja";

/** «Nueva caja fuerte» de la sucursal elegida: solo su nombre (la sucursal la fija el servidor). */
export function AltaDeCajaFuerte({ crear }: Readonly<{ crear: AccionDeCajaFuerte }>) {
  const [abierta, setAbierta] = useState(false);
  if (!abierta) {
    return (
      <Boton
        variante="secundaria"
        alTocar={() => {
          setAbierta(true);
        }}
      >
        {texto({}, "caja.fuerte.nueva")}
      </Boton>
    );
  }
  return (
    <FormularioDeAlta
      crear={crear}
      cerrar={() => {
        setAbierta(false);
      }}
    />
  );
}

function FormularioDeAlta({
  crear,
  cerrar,
}: Readonly<{ crear: AccionDeCajaFuerte; cerrar: () => void }>) {
  const router = useRouter();
  const [nombre, setNombre] = useState("");
  const { envio, enviarCon, rechazo, referenciaIncierta, ocupado } = useEnvioDeCaja<string>(
    (enviado) => crear({ nombre: enviado }),
    () => {
      cerrar();
      router.refresh();
    },
  );
  return (
    <CuerpoDeFormularioDeCaja
      alEnviar={() => {
        enviarCon(nombre);
      }}
      textoDeEnviar={texto({}, "caja.accion.guardar")}
      puedeEnviar={nombre.trim() !== "" && !envio.bloqueado}
      textoDeCancelar={texto({}, "caja.accion.cancelar")}
      alCancelar={cerrar}
      ocupado={ocupado}
      enCurso={envio.enCurso}
      incierto={envio.estado.tipo === "incierto"}
      referenciaIncierta={referenciaIncierta}
      rechazo={rechazo}
      motivoQueNoPuede={envio.motivoQueNoPuede}
    >
      <Campo
        dato="nombre-de-caja-fuerte"
        etiqueta={texto({}, "caja.campo.nombre")}
        valor={nombre}
        alCambiar={setNombre}
        autoComplete="off"
        deshabilitado={ocupado}
      />
    </CuerpoDeFormularioDeCaja>
  );
}
