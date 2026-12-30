import type { RolDeEmpresa } from "../../../../../src/capacidades/permisos/roles";
import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { hoyEnArgentina } from "../../../../../src/primitivas/tiempo/fecha-civil-hasta-hoy";
import type { TonoDeEstado } from "../../componentes/Insignia";
import {
  RUTAS_DE_CUENTA,
  rutaDeLaFichaDeInvitacion,
  rutaDeLaFichaDeUsuario,
  rutaDeReactivarUsuario,
} from "../sesion/rutas-de-cuenta";
import { textoDelRol } from "../sesion/textos-de-empresa";

/** El rol de una persona: el texto del rol base, o el nombre del rol propio tal cual lo escribió el gerente. */
const textoDelRolDeUsuario = (
  rol: UsuarioParaLaPantalla["rol"],
  diccionario: DiccionarioResuelto,
): string => (typeof rol === "string" ? textoDelRol(rol, diccionario) : rol.propio);

/**
 * El modelo de «Usuarios» (maqueta `usuarios.html`, `vLista`, `vUsuario` y la confirmación de desactivar): de lo que entrega el servidor a lo que dibuja la pantalla, con todo el texto ya resuelto. Puro: sin React ni servidor.
 * El orden es el del servidor (email). El estado se dice SIEMPRE con texto (la insignia lleva su texto; el color solo no alcanza). Una invitación vencida se marca por lo que dice el servidor
 * (`vencida`, calculado con su reloj): acá no se vuelve a decidir. El vencimiento llega como instante ISO UTC y se muestra dd/mm/aaaa en la zona de Argentina con la regla de fechas del
 * proyecto (`hoyEnArgentina` + `fechaParaMostrar`): un vencimiento a las 02:00 UTC es todavía el día anterior en Argentina.
 */

/**
 * Lo que entrega el servidor (`src/composicion/usuarios-web.ts`, que la interfaz no importa: las apps entran por `apps/web/servidor`). Misma forma, declarada acá por lo que la pantalla usa:
 * lista blanca de campos, sin sucursales, token ni hash. `venceEn` es un instante ISO UTC.
 */
export type UsuarioParaLaPantalla = Readonly<{
  personaId: string;
  email: string;
  /** El rol base, o el nombre del rol propio (lo escribió el gerente: se muestra tal cual). */
  rol: RolDeEmpresa | Readonly<{ propio: string }>;
  activo: boolean;
}>;

type InvitacionParaLaPantalla = Readonly<{
  invitacionId: string;
  email: string;
  rol: RolDeEmpresa;
  venceEn: string;
  vencida: boolean;
}>;

export type ListaDeUsuariosParaLaPantalla = Readonly<{
  usuarios: readonly UsuarioParaLaPantalla[];
  invitaciones: readonly InvitacionParaLaPantalla[];
}>;

/** Una insignia: el texto del estado y su tono (`null` en `tono` no existe: «Pendiente» es neutra). */
type InsigniaArmada = Readonly<{ tono: TonoDeEstado | "neutro"; texto: string }>;

type FilaDeUsuarioArmada = Readonly<{
  personaId: string;
  email: string;
  /** El rol, traducido. */
  rol: string;
  /** Adónde lleva la fila (la ficha). */
  href: string;
  /** «Desactivado» si la membresía está apagada; `null` si está activa (no se dibuja nada). */
  insignia: InsigniaArmada | null;
}>;

type FilaDeInvitacionArmada = Readonly<{
  invitacionId: string;
  /** Adónde lleva la fila (la ficha de la invitación, donde se reenvía o se revoca). */
  href: string;
  email: string;
  rol: string;
  /** «Vence el 29/11/2026». */
  vence: string;
  /** «Vencida» o «Pendiente». */
  insignia: InsigniaArmada;
}>;

export type ListaDeUsuariosArmada = Readonly<{
  /** El botón «Invitar»: solo con el permiso (`usuarios.invitar`); `null` sin él, no se dibuja (todo nace cerrado). */
  invitar: Readonly<{ texto: string; href: string }> | null;
  usuarios: readonly FilaDeUsuarioArmada[];
  /** El bloque de invitaciones; `null` si no hay ninguna (no se dibuja ni el encabezado). */
  invitaciones: Readonly<{ encabezado: string; filas: readonly FilaDeInvitacionArmada[] }> | null;
}>;

/** La fecha civil de Argentina del instante, dd/mm/aaaa. Un instante que no se puede leer lanza: falla cerrada, nunca un valor a medias. */
export function fechaDeVencimiento(venceEn: string): string {
  const fecha = hoyEnArgentina(new Date(venceEn));
  if (!fecha.ok) throw new RangeError("vencimiento: no es un instante válido");
  return fechaParaMostrar(fecha.valor);
}

function filaDeUsuario(
  u: UsuarioParaLaPantalla,
  diccionario: DiccionarioResuelto,
): FilaDeUsuarioArmada {
  return {
    personaId: u.personaId,
    email: u.email,
    rol: textoDelRolDeUsuario(u.rol, diccionario),
    href: rutaDeLaFichaDeUsuario(u.personaId),
    insignia: u.activo
      ? null
      : { tono: "aviso", texto: texto(diccionario, "catalogo.estado.desactivado") },
  };
}

function filaDeInvitacion(
  i: InvitacionParaLaPantalla,
  diccionario: DiccionarioResuelto,
): FilaDeInvitacionArmada {
  return {
    invitacionId: i.invitacionId,
    href: rutaDeLaFichaDeInvitacion(i.invitacionId),
    email: i.email,
    rol: textoDelRol(i.rol, diccionario),
    vence: texto(diccionario, "usuarios.invitacion.vence_el", {
      fecha: fechaDeVencimiento(i.venceEn),
    }),
    insignia: i.vencida
      ? { tono: "peligro", texto: texto(diccionario, "usuarios.invitacion.vencida") }
      : { tono: "neutro", texto: texto(diccionario, "fiscal.pantalla.config_cartel_pendiente") },
  };
}

/** La lista de usuarios y, debajo, las invitaciones pendientes (solo si hay). «Invitar» solo si `puedeInvitar` (la oferta de `usuarios.invitar`, que el servidor vuelve a exigir al invitar). */
export function armarLaListaDeUsuarios(
  lista: ListaDeUsuariosParaLaPantalla,
  diccionario: DiccionarioResuelto = {},
  puedeInvitar = false,
): ListaDeUsuariosArmada {
  return {
    invitar: puedeInvitar
      ? {
          texto: texto(diccionario, "usuarios.lista.invitar"),
          href: RUTAS_DE_CUENTA.invitarUsuario,
        }
      : null,
    usuarios: lista.usuarios.map((u) => filaDeUsuario(u, diccionario)),
    invitaciones:
      lista.invitaciones.length === 0
        ? null
        : {
            encabezado: texto(diccionario, "usuarios.lista.invitaciones"),
            filas: lista.invitaciones.map((i) => filaDeInvitacion(i, diccionario)),
          },
  };
}

/** Lo que dice el cuadro de confirmar desactivar y sus botones, todo ya resuelto. */
export type DesactivarArmado = Readonly<{
  /** El botón de la ficha que abre el cuadro («Desactivar»). */
  boton: string;
  /** «¿Desactivar a ana@x.test?»: el título del cuadro. */
  titulo: string;
  /** «Se corta su acceso ahora.» */
  detalle: string;
  /** El botón que envía («Desactivar»). */
  confirmar: string;
  cancelar: string;
  cerrar: string;
  enviando: string;
}>;

/** La ficha de una persona: su email es el título; el rol y el estado, en dos renglones; y, si corresponde, el botón de desactivar. */
export type FichaDeUsuarioArmada = Readonly<{
  email: string;
  renglones: readonly Readonly<{
    rotulo: string;
    valor: string | null;
    insignia: InsigniaArmada | null;
  }>[];
  /** Los textos del botón y del cuadro; `null` si la ficha no ofrece desactivar (no se dibuja nada). */
  desactivar: DesactivarArmado | null;
  /** «Reactivar»: un enlace al formulario de invitar con la persona (la reactivación es una invitación nueva con el mismo rol); `null` si la ficha no lo ofrece (no se dibuja nada). */
  reactivar: Readonly<{ texto: string; href: string }> | null;
}>;

/**
 * Quién mira y qué puede: lo único que decide si la ficha OFRECE «Desactivar» o «Reactivar». Sin esto no se ofrece nada (todo nace cerrado). Es una ayuda, no una autorización: las acciones vuelven a pasar por el
 * guard y el dominio, que imponen quién puede desactivar a quién; acá solo se evita ofrecer lo que nunca va a funcionar (el gerente, uno mismo, quien ya está desactivado, quien no tiene el permiso). Si no se sabe quién
 * mira (`personaId` nulo) tampoco se ofrece desactivar: no se puede asegurar que no sea uno mismo. «Reactivar» es una invitación nueva: lo ofrece quien puede invitar (`puedeReactivar`) y solo en una persona desactivada.
 */
export type QuienMiraLaFicha = Readonly<{
  personaId: string | null;
  puedeDesactivar: boolean;
  puedeReactivar: boolean;
}>;

export function armarLaFichaDeUsuario(
  u: UsuarioParaLaPantalla,
  diccionario: DiccionarioResuelto = {},
  quienMira: QuienMiraLaFicha | null = null,
): FichaDeUsuarioArmada {
  const seOfrece =
    quienMira !== null &&
    quienMira.puedeDesactivar &&
    quienMira.personaId !== null &&
    u.activo &&
    u.rol !== "GERENTE" &&
    u.personaId !== quienMira.personaId;
  const seOfreceReactivar =
    quienMira !== null && quienMira.puedeReactivar && !u.activo && u.rol !== "GERENTE";
  return {
    email: u.email,
    renglones: [
      {
        rotulo: texto(diccionario, "usuarios.campo.rol"),
        valor: textoDelRolDeUsuario(u.rol, diccionario),
        insignia: null,
      },
      {
        rotulo: texto(diccionario, "fiscal.pantalla.listado_rotulo_estado"),
        valor: null,
        insignia: u.activo
          ? { tono: "exito", texto: texto(diccionario, "caja.estado.activo") }
          : { tono: "aviso", texto: texto(diccionario, "catalogo.estado.desactivado") },
      },
    ],
    desactivar: seOfrece
      ? {
          boton: texto(diccionario, "caja.accion.desactivar"),
          titulo: texto(diccionario, "usuarios.desactivar.titulo", { email: u.email }),
          detalle: texto(diccionario, "usuarios.desactivar.detalle"),
          confirmar: texto(diccionario, "caja.accion.desactivar"),
          cancelar: texto(diccionario, "caja.accion.cancelar"),
          cerrar: texto(diccionario, "vidriera.producto.cerrar"),
          enviando: texto(diccionario, "conexion.enviando"),
        }
      : null,
    reactivar: seOfreceReactivar
      ? {
          texto: texto(diccionario, "caja.accion.reactivar"),
          href: rutaDeReactivarUsuario(u.personaId),
        }
      : null,
  };
}

/** Una casilla del editor de sucursales: solo las sucursales ACTIVAS se ofrecen; viene tildada si el empleado la tiene asignada. */
export type OpcionDeSucursalDelEditor = Readonly<{ id: string; nombre: string; marcada: boolean }>;

export type EditorDeSucursalesArmado = Readonly<{
  /** «Sucursales», el nombre del grupo de casillas. */
  rotulo: string;
  /** «Guardar». */
  guardar: string;
  opciones: readonly OpcionDeSucursalDelEditor[];
}>;

/**
 * El editor de sucursales de la ficha de un empleado (maqueta `usuarios.html`, `vUsuario` y `checks`): una casilla por sucursal activa y «Guardar». Las tildadas son las del servidor (asignación
 * efectiva). Puro: el servidor decide qué sucursales se ofrecen y si la persona puede guardar.
 */
export function armarElEditorDeSucursales(
  opciones: readonly OpcionDeSucursalDelEditor[],
  diccionario: DiccionarioResuelto = {},
): EditorDeSucursalesArmado {
  return {
    rotulo: texto(diccionario, "usuarios.campo.sucursales"),
    guardar: texto(diccionario, "catalogo.accion.guardar"),
    opciones,
  };
}

export type EditorDeNombreArmado = Readonly<{
  /** «Nombre para mostrar». */
  rotulo: string;
  /** «Guardar». */
  guardar: string;
  valorInicial: string;
  /** La versión que se vio: la devuelve el guardado. */
  version: number;
}>;

/** El campo «Nombre para mostrar» de la ficha. Puro: el servidor decide si hay campo y qué forma se admite. */
export function armarElEditorDeNombre(
  actual: Readonly<{ nombre: string; version: number }>,
  diccionario: DiccionarioResuelto = {},
): EditorDeNombreArmado {
  return {
    rotulo: texto(diccionario, "usuarios.campo.nombre_para_mostrar"),
    guardar: texto(diccionario, "catalogo.accion.guardar"),
    valorInicial: actual.nombre,
    version: actual.version,
  };
}
