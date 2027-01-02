"use client";

import { useState } from "react";
import { Campo } from "../../componentes/Campo";
import { Selector } from "../../componentes/Selector";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { VentanaDeReservas } from "../reservas/VentanaDeReservas.cliente";
import type {
  OpcionDeUsuario,
  TextosDeProfesionales,
  TurnoQueQueda,
} from "./modelo-de-profesionales";

/**
 * La ventana de alta y de edición de un profesional (Turnos): nombre y usuario y, al editar, desde cuándo se lo da de baja. Con fecha de baja muestra, ANTES de guardar, los turnos que ya tiene
 * dados desde ese día: no se cancelan. La validez la decide el servidor.
 */
export function VentanaDeProfesional({
  abrir,
  titulo,
  accion,
  textos,
  usuarios,
  nombre: nombreInicial = "",
  personaId: personaInicial = "",
  baja,
  primaria = false,
}: Readonly<{
  abrir: string;
  titulo: string;
  accion: AccionDeFormulario;
  textos: TextosDeProfesionales;
  usuarios: readonly OpcionDeUsuario[];
  nombre?: string;
  personaId?: string;
  /** Solo al editar. */
  baja?: Readonly<{ desde: string; pendientes: readonly TurnoQueQueda[] }>;
  primaria?: boolean;
}>) {
  const [nombre, setNombre] = useState(nombreInicial);
  const [personaId, setPersonaId] = useState(personaInicial);
  const [desde, setDesde] = useState(baja?.desde ?? "");
  const quedan = desde === "" ? [] : (baja?.pendientes ?? []).filter((t) => t.dia >= desde);
  return (
    <VentanaDeReservas
      abrir={abrir}
      varianteDeAbrir={primaria ? "primaria" : "secundaria"}
      titulo={titulo}
      accion={accion}
      confirmar={textos.guardar}
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo={nombre.trim() !== ""}
    >
      <Campo
        dato="nombre-de-profesional"
        etiqueta={textos.nombre}
        nombre="nombre"
        valor={nombre}
        alCambiar={setNombre}
        autoComplete="off"
      />
      <Selector
        dato="usuario-de-profesional"
        etiqueta={textos.usuario}
        nombre="personaId"
        valor={personaId}
        alCambiar={setPersonaId}
        opciones={usuarios}
        textoDeElegir={textos.sinUsuario}
      />
      {baja === undefined ? null : (
        <Campo
          dato="baja-de-profesional"
          etiqueta={textos.bajaDesde}
          nombre="bajaDesde"
          tipo="date"
          valor={desde}
          alCambiar={setDesde}
          ayuda={textos.bajaAyuda}
        />
      )}
      {quedan.length === 0 ? null : (
        <div>
          <p>{textos.quedan.replace("{cantidad}", String(quedan.length))}</p>
          <ul>
            {quedan.map((t) => (
              <li key={t.texto}>{t.texto}</li>
            ))}
          </ul>
        </div>
      )}
    </VentanaDeReservas>
  );
}
