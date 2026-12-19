import { atenderElCorreoRecibido } from "../../../../servidor/rutas-de-sistema";

// El webhook de Resend con el correo recibido (respuestas a los pedidos de pago). Sin sesión: la garantía es la firma del webhook; sin firma
// válida, 401 sin cuerpo. Solo POST (es lo que manda Resend); cualquier otro método lo rechaza Next con 405 y sin ejecutar nada.

// `pg` necesita Node, y esto no se cachea nunca ni se genera al compilar.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Leer el correo en la API de Resend y guardarlo entra de sobra; el tope evita que un colgado ocupe la función.
export const maxDuration = 30;

export const POST = atenderElCorreoRecibido;
