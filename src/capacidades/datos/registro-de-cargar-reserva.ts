import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/**
 * Los datos de la pantalla «Cargar reserva» de Reservas en el registro de datos (ver `registro.ts`): el huésped (titular, contacto y documento del titular; DEC-RES-042) y, por cada habitación, qué
 * habitación, qué noches, qué producto y cama, cuánta gente y el importe pactado. Los largos, los rangos y las formas viven UNA vez, en las primitivas y en `src/modulos/reservas/dominio/` (la ficha del
 * dato): la pantalla no escribe ningún número. No se reusan los datos de «Clientes» ni «Facturación» (mismo contenido, pero otro módulo, otro permiso y otro propósito).
 */

const FORMULARIO = "apps/web/ui/plantillas/reservas/FormularioDeCargarReserva.cliente.tsx";
const TARJETA = "apps/web/ui/plantillas/reservas/TarjetaDeHabitacion.cliente.tsx";
const DOMINIO_DE_ESTADIAS = "src/modulos/reservas/dominio/estadias.ts";
const DOMINIO_DE_ARMADOS = "src/modulos/reservas/dominio/armados.ts";
const REQUIERE_RESERVAS = { modulo: "reservas", estadoDeEmpresa: ["ACTIVE"] } as const;
const PONER = ["estadias.crear"] as const;

const DE_LA_RESERVA = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/decisiones-del-dueno-2026-12.md (decisiones de Reservas del 12/12/2026), la maqueta «Cargar reserva v1» (DEC-RES-043) y el documento solo del titular (DEC-RES-042); quién: Gerente, Administrador y Operador",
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

export const DATOS_DE_CARGAR_RESERVA = {
  "titular-de-la-estadia": delHuesped(
    "src/primitivas/texto/titular-de-estadia.ts",
    "Nombre del titular de la reserva, una sola vez: se copia a cada habitación (obligatorio, de 1 a 120 caracteres).",
  ),
  "telefono-de-la-estadia": delHuesped(
    "src/primitivas/contacto/telefono.ts",
    "Teléfono del titular de la reserva (opcional).",
  ),
  "email-de-la-estadia": delHuesped(
    "src/primitivas/contacto/email.ts",
    "Email del titular de la reserva (opcional).",
  ),
  "tipo-de-documento-de-la-estadia": delHuesped(
    "src/primitivas/identificacion-fiscal/documento.ts",
    "Tipo del documento del titular de la reserva (opcional; va completo con el número o no va).",
  ),
  "numero-de-documento-de-la-estadia": delHuesped(
    "src/primitivas/identificacion-fiscal/documento.ts",
    "Número del documento del titular de la reserva (opcional; se valida según su tipo).",
  ),
  "nota-de-la-reserva": delHuesped(
    "src/primitivas/texto/nota-de-estadia.ts",
    "Nota de la reserva (opcional, una línea).",
  ),
  "habitacion-de-la-estadia": deLaHabitacion(
    DOMINIO_DE_ESTADIAS,
    "La habitación de cada tarjeta, de las que hoy se ofrecen y admiten algún armado activo.",
  ),
  "entrada-de-la-estadia": deLaHabitacion(
    DOMINIO_DE_ESTADIAS,
    "La primera noche de cada habitación de la reserva (desde hoy).",
  ),
  "salida-de-la-estadia": deLaHabitacion(
    DOMINIO_DE_ESTADIAS,
    "El día de salida de cada habitación de la reserva: la noche de ese día no se ocupa.",
  ),
  "producto-de-la-estadia": deLaHabitacion(
    DOMINIO_DE_ARMADOS,
    "El producto de cada habitación (su tipo y el armado que ESA habitación admite).",
  ),
  "cama-de-la-estadia": deLaHabitacion(
    DOMINIO_DE_ARMADOS,
    "La cama de cada habitación, entre las que ofrece el armado elegido (si es una sola, se completa sola).",
  ),
  "adultos-de-la-estadia": deLaHabitacion(
    DOMINIO_DE_ESTADIAS,
    "Cuántos adultos se alojan en cada habitación (al menos uno).",
  ),
  "menores-de-la-estadia": deLaHabitacion(
    DOMINIO_DE_ESTADIAS,
    "Cuántos menores se alojan en cada habitación (puede ser cero).",
  ),
  "importe-pactado-de-la-estadia": deLaHabitacion(
    "src/primitivas/dinero/forma-del-importe.ts",
    "El importe pactado de cada habitación (opcional, en pesos): texto decimal con punto y hasta dos decimales.",
  ),
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
