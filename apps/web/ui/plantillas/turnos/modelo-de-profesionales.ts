import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import type { FechaCivil } from "../../../../../src/primitivas/tiempo/fecha-civil";
import { fechaYHoraParaMostrar } from "../../../../../src/primitivas/tiempo/instante-para-mostrar";
import { textosDeLasVentanas, type TextosDeLasVentanas } from "../reservas/modelo-de-reservas";

/** El modelo de vista de «Profesionales» (Turnos). Puro: sin React ni servidor. Sin textos propios: todos salen del catálogo (`turnos.profesionales.*`). */

export type DatosDeLosProfesionales = Readonly<{
  profesionales: readonly Readonly<{
    id: string;
    nombre: string;
    personaId: string | null;
    bajaDesde: string | null;
    version: number;
    pendientes:
      | readonly Readonly<{
          inicio: string;
          dia: string;
          cliente: string;
          telefono: string | null;
        }>[]
      | null;
  }>[];
  usuarios: readonly Readonly<{
    personaId: string;
    nombre: string | null;
    correo: string | null;
    numero: number | null;
  }>[];
}>;

export type OpcionDeUsuario = Readonly<{ valor: string; etiqueta: string }>;
export type TurnoQueQueda = Readonly<{ dia: string; texto: string }>;

export type TextosDeProfesionales = TextosDeLasVentanas &
  Readonly<{
    nombre: string;
    usuario: string;
    sinUsuario: string;
    bajaDesde: string;
    bajaAyuda: string;
    /** Con el marcador `{cantidad}` sin reemplazar: la ventana cuenta según la fecha elegida. */
    quedan: string;
  }>;

type FilaDeProfesional = Readonly<{
  id: string;
  version: number;
  nombre: string;
  /** El usuario elegido y, si está de baja, desde cuándo. */
  detalle: string;
  editar: Readonly<{
    texto: string;
    titulo: string;
    nombre: string;
    personaId: string;
    bajaDesde: string;
    usuarios: readonly OpcionDeUsuario[];
    pendientes: readonly TurnoQueQueda[];
  }>;
}>;

export type ListaDeProfesionalesArmada = Readonly<{
  agregar: Readonly<{ texto: string; titulo: string; usuarios: readonly OpcionDeUsuario[] }>;
  vacio: string | null;
  filas: readonly FilaDeProfesional[];
  textos: TextosDeProfesionales;
}>;

export function armarLosProfesionales(
  datos: DatosDeLosProfesionales,
  d: DiccionarioResuelto = {},
): ListaDeProfesionalesArmada {
  const etiquetaDe = (u: DatosDeLosProfesionales["usuarios"][number]): string => {
    const distintivo =
      u.correo ??
      (u.numero === null
        ? null
        : texto(d, "turnos.profesionales.usuario_numero", { numero: String(u.numero) }));
    if (u.nombre === null) return distintivo ?? u.personaId;
    return distintivo === null ? u.nombre : `${u.nombre} · ${distintivo}`;
  };
  const deQuien = new Map(
    datos.profesionales.flatMap((p) =>
      p.personaId === null ? [] : [[p.personaId, p.id] as const],
    ),
  );
  /** Los usuarios para elegir en la ventana de `profesionalId` (o en el alta): el que ya es otro profesional se dice. */
  const opciones = (profesionalId: string | null): readonly OpcionDeUsuario[] =>
    datos.usuarios.map((u) => {
      const otro = deQuien.get(u.personaId);
      return {
        valor: u.personaId,
        etiqueta:
          otro === undefined || otro === profesionalId
            ? etiquetaDe(u)
            : texto(d, "turnos.profesionales.usuario_ocupado", { usuario: etiquetaDe(u) }),
      };
    });
  const titulo = texto(d, "turnos.profesionales.ventana");
  const sinUsuario = texto(d, "turnos.profesionales.sin_usuario");
  return {
    agregar: { texto: texto(d, "turnos.profesionales.agregar"), titulo, usuarios: opciones(null) },
    vacio: datos.profesionales.length === 0 ? texto(d, "turnos.profesionales.vacio") : null,
    textos: {
      ...textosDeLasVentanas(d),
      nombre: texto(d, "turnos.profesionales.nombre"),
      usuario: texto(d, "turnos.profesionales.usuario"),
      sinUsuario,
      bajaDesde: texto(d, "turnos.profesionales.baja_desde"),
      bajaAyuda: texto(d, "turnos.profesionales.baja_ayuda"),
      quedan: texto(d, "turnos.profesionales.quedan", { cantidad: "{cantidad}" }),
    },
    filas: datos.profesionales.map((p) => {
      const usuario = datos.usuarios.find((u) => u.personaId === p.personaId);
      const baja =
        p.bajaDesde === null
          ? null
          : texto(d, "turnos.profesionales.de_baja", {
              fecha: fechaParaMostrar(p.bajaDesde as FechaCivil),
            });
      return {
        id: p.id,
        version: p.version,
        nombre: p.nombre,
        detalle: [usuario === undefined ? sinUsuario : etiquetaDe(usuario), baja]
          .filter((x) => x !== null)
          .join(" · "),
        editar: {
          texto: texto(d, "turnos.profesionales.editar"),
          titulo,
          nombre: p.nombre,
          personaId: p.personaId ?? "",
          bajaDesde: p.bajaDesde ?? "",
          usuarios: opciones(p.id),
          pendientes: (p.pendientes ?? []).map((t) => ({
            dia: t.dia,
            texto: [fechaYHoraParaMostrar(t.inicio), t.cliente, t.telefono]
              .filter((x) => x !== null)
              .join(" · "),
          })),
        },
      };
    }),
  };
}
