import type { RepositorioDeMembresias } from "../../identidad/publico";

/** Un usuario para elegir quién es un profesional. Los tres datos de más vienen SOLO cuando su nombre no alcanza para distinguirlo. */
export type UsuarioParaProfesional = Readonly<{
  personaId: string;
  nombre: string | null;
  /** El correo: solo si quien mira ya puede verlo en «Usuarios» (`usuarios.ver`). */
  correo: string | null;
  /** Sin permiso para el correo: su rol y su número entre los de igual nombre. */
  rol: string | null;
  numero: number | null;
}>;

type Miembros = Awaited<ReturnType<RepositorioDeMembresias["listarConEmail"]>>;

const clave = (nombre: string | null): string => (nombre ?? "").trim().toLocaleLowerCase("es");

/** Los miembros VIGENTES, por nombre. SUPUESTO del orquestador (DEC-RES-225): nombre y nada más, salvo nombre repetido o sin cargar. El número sale del orden de los ids: es estable. */
export function usuariosParaElegir(
  miembros: Miembros,
  puedeVerCorreos: boolean,
): readonly UsuarioParaProfesional[] {
  const vigentes = miembros
    .filter(({ membresia }) => membresia.activo)
    .sort(
      (a, b) =>
        clave(a.nombreParaMostrar).localeCompare(clave(b.nombreParaMostrar), "es") ||
        a.membresia.personaId.localeCompare(b.membresia.personaId),
    );
  return vigentes.map(({ membresia, email, nombreParaMostrar }) => {
    const iguales = vigentes.filter((v) => clave(v.nombreParaMostrar) === clave(nombreParaMostrar));
    const distinguir = nombreParaMostrar === null || iguales.length > 1;
    return {
      personaId: membresia.personaId,
      nombre: nombreParaMostrar,
      correo: distinguir && puedeVerCorreos ? email : null,
      rol: distinguir && !puedeVerCorreos ? membresia.rol : null,
      numero:
        distinguir && !puedeVerCorreos
          ? iguales.findIndex((v) => v.membresia.personaId === membresia.personaId) + 1
          : null,
    };
  });
}
