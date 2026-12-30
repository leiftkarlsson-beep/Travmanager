import {env} from "cloudflare:workers";
export const brand="TravManager";
export const existingSendKey=async()=>env.RESEND_API_KEY;
export const existingReadKey=async()=>undefined;
export const legacyFrom=()=>env.TM_MAIL_FROM;
