import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";

let warned = false;

// Generic REST SMS gateway client — shaped loosely like MSG91/Twilio-style
// APIs. Swap the fetch call below for whichever provider actually gets
// used; everything upstream (dispatch.worker.js) only cares about the
// true/false return value.
export async function sendSms({ to, message }) {
  if (!env.SMS_API_KEY || !env.SMS_API_URL) {
    if (!warned) {
      logger.warn("SMS_API_KEY/SMS_API_URL not set — SMS fallback disabled (ws + push still work)");
      warned = true;
    }
    return false;
  }
  if (!to) return false;

  try {
    const res = await fetch(env.SMS_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.SMS_API_KEY}`,
      },
      body: JSON.stringify({
        sender_id: env.SMS_SENDER_ID,
        to,
        message,
      }),
    });
    if (!res.ok) {
      logger.error(`SMS gateway responded ${res.status}`);
      return false;
    }
    return true;
  } catch (err) {
    logger.error({ err }, "SMS send failed");
    return false;
  }
}

// Templates kept short and ASCII-safe — SMS has a 160-char single-segment
// limit and NER's low-connectivity zones are exactly where this channel
// matters most, so keep it cheap (one segment) by default.
export function buildAlertSmsBody({ title, road_name, severity }) {
  const text = `PRAVAH ALERT [${severity?.toUpperCase()}]: ${title}${road_name ? ` (${road_name})` : ""}`;
  return text.length > 160 ? `${text.slice(0, 157)}...` : text;
}
