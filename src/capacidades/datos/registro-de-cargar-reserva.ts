import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/**
 * Los datos de la pantalla «Cargar reserva» de Reservas en el registro de datos (ver `registro.ts`): el huésped (titular, contacto y documento del titular; DEC-RES-042) y, por cada habitación, qué
 * habitación, qué noches, qué producto y cama, cuánta gente y el importe pactado. Los largos, los rangos y las formas viven UNA vez, en las primitivas y en `src/modulos/reservas/dominio/` (la ficha del
 * dato): la pantalla no escribe ningún número. No se reusan los datos de «Clientes» ni «Facturación» (mismo contenido, pero otro módulo, otro permiso y otro propósito).
 */

const FORMULARIO = "apps/web/ui/plantillas/reservas/FormularioDeCargarReserva.cliente.tsx";
const TARJETA = "apps/web/ui/plantillas/reservas/TarjetaDeHabitacion.cliente.tsx";
/** Las ventanas de modificar una habitación desde la ficha de la reserva (DEC-RES-049): reusan los mismos datos, con la acción de cada cambio. */
const VENTANAS_DE_MODIFICAR =
  "apps/web/ui/plantillas/reservas/VentanasDeModificarLaHabitacion.cliente.tsx";
const DOMINIO_DE_ESTADIAS = "src/modulos/reservas/dominio/estadias.ts";
const DOMINIO_DE_ARMADOS = "src/modulos/reservas/dominio/armados.ts";
const REQUIERE_RESERVAS = { modulo: "reservas", estadoDeEmpresa: ["ACTIVE"] } as const;
const PONER = ["estadias.crear"] as const;

const DE_LA_RESERVA = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/decisiones-del-dueno-2026-12.md (decisiones de Reservas del 12/12/2026), la maqueta «Cargar reserva v1» (DEC-RES-043) y el documento solo del titular (DEC-RES-042); quién: Gerente, Administrador y Operador",
});

const AL_MODIFICAR = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/decisiones-del-dueno-2026-12.md (13/12/2026, «Aprobadas las dos maquetas»: maqueta «Modificar una habitación», DEC-RES-049); quién: quien tenga la acción de editar o de reprogramar estadías",
});

const delHuesped = (ficha: string, para: string): DefinicionDeDato => ({
  ficha,
  propositos: [DE_LA_RESERVA(para)],
  consumidores: [FORMULARIO],
  ponerPor: PONER,
  requiere: REQUIERE_RESERVAS,
});

const deLaHabitacion = (ficha: string, para: string): DefinicionDeDato => ({
  ficha,
  propositos: [DE_LA_RESERVA(para)],
  consumidores: [TARJETA],
  ponerPor: PONER,
  requiere: REQUIERE_RESERVAS,
});

/** Un dato de «Cargar reserva» que también se corrige desde la ficha de la reserva, con la acción `al` (`estadias.editar` o `estadias.reprogramar`). */
const tambienAlModificar = (
  dato: DefinicionDeDato,
  al: "estadias.editar" | "estadias.reprogramar",
  para: string,
): DefinicionDeDato => ({
  ficha: dato.ficha,
  propositos: [dato.propositos[0], ...dato.propositos.slice(1), AL_MODIFICAR(para)],
  consumidores: [dato.consumidores[0], ...dato.consumidores.slice(1), VENTANAS_DE_MODIFICAR],
  ponerPor: [...PONER, al],
  requiere: REQUIERE_RESERVAS,
});

export const DATOS_DE_CARGAR_RESERVA = {
  "titular-de-la-estadia": tambienAlModificar(
    delHuesped(
      "src/primitivas/texto/titular-de-estadia.ts",
      "Nombre del titular de la reserva, una sola vez: se copia a cada habitación (obligatorio, de 1 a 120 caracteres).",
    ),
    "estadias.editar",
    "Corregir el titular de UNA habitación de la reserva.",
  ),
  "telefono-de-la-estadia": tambienAlModificar(
    delHuesped(
      "src/primitivas/contacto/telefono.ts",
      "Teléfono del titular de la reserva (opcional).",
    ),
    "estadias.editar",
    "Corregir el teléfono del titular de UNA habitación.",
  ),
  "email-de-la-estadia": tambienAlModificar(
    delHuesped("src/primitivas/contacto/email.ts", "Email del titular de la reserva (opcional)."),
    "estadias.editar",
    "Corregir el email del titular de UNA habitación.",
  ),
  "tipo-de-documento-de-la-estadia": tambienAlModificar(
    delHuesped(
      "src/primitivas/identificacion-fiscal/documento.ts",
      "Tipo del documento del titular de la reserva (opcional; va completo con el número o no va).",
    ),
    "estadias.editar",
    "Corregir el tipo de documento del titular de UNA habitación.",
  ),
  "numero-de-documento-de-la-estadia": tambienAlModificar(
    delHuesped(
      "src/primitivas/identificacion-fiscal/documento.ts",
      "Número del documento del titular de la reserva (opcional; se valida según su tipo).",
    ),
    "estadias.editar",
    "Corregir el número de documento del titular de UNA habitación.",
  ),
  "nota-de-la-reserva": delHuesped(
    "src/primitivas/texto/nota-de-estadia.ts",
    "Nota de la reserva (opcional, una línea).",
  ),
  "habitacion-de-la-estadia": deLaHabitacion(
    DOMINIO_DE_ESTADIAS,
    "La habitación de cada tarjeta, de las que hoy se ofrecen y admiten algún armado activo.",
  ),
  "entrada-de-la-estadia": tambienAlModificar(
    deLaHabitacion(
      DOMINIO_DE_ESTADIAS,
      "La primera noche de cada habitación de la reserva (desde hoy).",
    ),
    "estadias.reprogramar",
    "Reprogramar la primera noche de UNA habitación (con el huésped en la casa no se mueve).",
  ),
  "salida-de-la-estadia": tambienAlModificar(
    deLaHabitacion(
      DOMINIO_DE_ESTADIAS,
      "El día de salida de cada habitación de la reserva: la noche de ese día no se ocupa.",
    ),
    "estadias.reprogramar",
    "Reprogramar el día de salida de UNA habitación.",
  ),
  "producto-de-la-estadia": tambienAlModificar(
    deLaHabitacion(
      DOMINIO_DE_ARMADOS,
      "El producto de cada habitación (su tipo y el armado que ESA habitación admite).",
    ),
    "estadias.editar",
    "Cambiar el producto de UNA habitación por otro que ESA habitación admite.",
  ),
  "cama-de-la-estadia": tambienAlModificar(
    deLaHabitacion(
      DOMINIO_DE_ARMADOS,
      "La cama de cada habitación, entre las que ofrece el armado elegido (si es una sola, se completa sola).",
    ),
    "estadias.editar",
    "Cambiar la cama de UNA habitación, entre las que ofrece el producto elegido.",
  ),
  "adultos-de-la-estadia": tambienAlModificar(
    deLaHabitacion(
      DOMINIO_DE_ESTADIAS,
      "Cuántos adultos se alojan en cada habitación (al menos uno).",
    ),
    "estadias.editar",
    "Corregir cuántos adultos se alojan en UNA habitación.",
  ),
  "menores-de-la-estadia": tambienAlModificar(
    deLaHabitacion(
      DOMINIO_DE_ESTADIAS,
      "Cuántos menores se alojan en cada habitación (puede ser cero).",
    ),
    "estadias.editar",
    "Corregir cuántos menores se alojan en UNA habitación.",
  ),
  "importe-pactado-de-la-estadia": deLaHabitacion(
    "src/primitivas/dinero/forma-del-importe.ts",
    "El importe pactado de cada habitación (opcional, en pesos): texto decimal con punto y hasta dos decimales.",
  ),
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
