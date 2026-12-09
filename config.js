// Direcciones públicas de Neon (no son secretas: la seguridad está en la base).
export const NEON_AUTH_URL = "https://ep-young-snow-b64465yr.neonauth.c-2.sa-east-1.aws.neon.tech/neondb/auth";
export const NEON_DATA_API_URL = "https://ep-young-snow-b64465yr.apirest.c-2.sa-east-1.aws.neon.tech/neondb/rest/v1";

// Instalación propia (PostgREST + PostgreSQL en vez de Neon): dirección de la API, p. ej. "/api".
// Vacío = se usa Neon.
export const API_LOCAL = "";

// Plazo de la recepción definitiva, en días desde FECHA FIN (2 años).
export const PLAZO_RECEPCION_DIAS = 730;

