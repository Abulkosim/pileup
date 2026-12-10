// Deterministic stripper for the "stripped" eval variant: removes explicit error codes and error-text snippets,
// so grouping must rely on meaning (symptom, carrier, destination, timing), not on a pasted code.
import type { Ticket } from '../src/core/types.js';

const ERRORISH = /\b(http|error|erreur|errores?|err|code|c[óo]digo|status|statut|estado|message|mensaje|exception|response|r[ée]ponse|respuesta|fault|failed|failure)\b/i;

/** Lines that look like pasted error output, stack frames or JSON. */
const PASTED_LINE = [
  /^\s*at\s+[\w.$<>]+\s*\(/, // stack frame
  /^\s*(traceback|caused by|exception|stack ?trace)\b/i,
  /^\s*\[?(ERROR|ERR|FATAL|WARN(ING)?|ERREUR)\]?\s*[:\]-]/, // log-style, upper case
  /^\s*\[(error|err|fatal|warn(ing)?|erreur)\]/i,
  /^\s*[{}[\]]\s*,?\s*$/, // bare JSON braces
  /^\s*"[\w.-]+"\s*:\s*/, // "key": value
  /^\s*[\w.-]+\s*=\s*\S+\s*$/, // key=value dumps
  /^\s*(HTTP\/\d(\.\d)?\s+)?[45]\d\d\b/, // a line starting with a status code
];

const STATUS_PHRASES =
  /\b(service unavailable|internal server error|bad gateway|gateway time-?out|request time-?out|forbidden|unauthori[sz]ed|bad request|not found|too many requests|unprocessable entity)\b/gi;

/** Inline JSON objects that carry error fields. */
const JSON_BLOCK = /\{[^{}]*"(error|errors|code|errorCode|error_code|message|status|statusCode|detail|fault)"[^{}]*\}/gi;

/** A 4xx/5xx status code next to an error-ish word, or prefixed by HTTP. */
const STATUS_CODE_CTX = [
  /\b(HTTP|error|erreur|error code|code|c[óo]digo|status|statut|estado|err)\s*[:#]?\s*[45]\d\d\b/gi,
  /\b[45]\d\d\s*(error|erreur|status|code)\b/gi,
];

/** Machine error codes: ERR_SOMETHING, SOME_ERROR_CODE, E1234, ERR-42, CODE123 after "code". */
const MACHINE_CODES = [
  /\b[A-Z][A-Z0-9]*_[A-Z0-9_]{2,}\b/g, // UPPER_SNAKE
  /\bERR[-_ ]?[A-Z0-9]{2,}\b/g,
  /\b(error code|errorcode|code erreur|code d'erreur|c[óo]digo de error)\s*[:#]?\s*[A-Z]{0,4}-?\d{2,}\b/gi,
];

/** A quoted snippet: 'xxx', "xxx", « xxx », “xxx”. */
const QUOTED = /(?<=^|[\s:(])'[^'\n]{3,200}'(?=[\s.,;:)!?]|$)|"[^"\n]{3,200}"|«[^»\n]{1,200}»|“[^”\n]{3,200}”/g;

/** A bare 4xx/5xx number that is not a quantity (500 orders, 400 g). */
const BARE_STATUS = /(?<![\d.,€$])\b[45]\d\d\b(?!\s*(commandes?|orders?|colis|parcels?|pedidos?|paquetes?|cartons?|cajas?|units?|unit[ée]s|pcs|pi[eè]ces|lignes?|lines?|l[ií]neas?|€|eur|euros?|kg|g|gr|ml|mm|cm|km|x|%|ref|r[ée]f[ée]rences?|articles?|items?|skus?|clients?|customers?|\d))/gi;

export function stripText(text: string): string {
  const lines = text
    .replace(JSON_BLOCK, '\u0000')
    .split('\n')
    .filter((l) => !PASTED_LINE.some((rx) => rx.test(l)))
    .filter((l) => !/^[\s\u0000]*\u0000[\s\u0000]*$/.test(l)) // a line that was only a JSON block
    .map((l) => l.replace(/\s*\u0000\s*/g, ' '));
  const s = lines
    .map((l) => {
      let x = l;
      const errLine = ERRORISH.test(l) || /\b(message|mensaje|dit|says|indique|pone)\b/i.test(l);
      x = x.replace(QUOTED, (q) => (errLine || /\b[45]\d\d\b/.test(q) || new RegExp(STATUS_PHRASES.source, 'i').test(q) ? '[...]' : q));
      x = x.replace(STATUS_CODE_CTX[0]!, (_m, w: string) => (/^http$/i.test(w) ? ' ' : `${w} `));
      x = x.replace(STATUS_CODE_CTX[1]!, (_m, w: string) => ` ${w}`);
      x = x.replace(STATUS_PHRASES, ' ');
      for (const rx of MACHINE_CODES) x = x.replace(rx, ' ');
      x = x.replace(BARE_STATUS, ' ');
      if (x === l) return l;
      return x.replace(/[ \t]{2,}/g, ' ').replace(/ +([,.])/g, '$1').trimEnd();
    })
    .join('\n');
  return s.replace(/\n{3,}/g, '\n\n').trim();
}

export function stripTicket(t: Ticket): Ticket {
  return { ...t, summary: stripText(t.summary), description: stripText(t.description) };
}
