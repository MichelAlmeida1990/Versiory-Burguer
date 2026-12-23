// Gate da loja + validação do cliente no servidor (Lote C).
// Sem inventar dado: config ausente NÃO fecha a loja nem bloqueia
// área/mínimo — só barra o que a loja cadastrou explicitamente
// (is_open=false, horário cadastrado, área ativa, pedido mínimo).

export class GateError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export interface StoreGateConfig {
  isOpen: boolean | null;
  openingHours: unknown;
  minOrderCents: number | null;
  deliveryAreas: { city: string | null; neighborhood: string | null }[];
}

const normalizeText = (value: unknown) =>
  typeof value === "string"
    ? value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase()
    : "";

export function normalizeBrPhone(phone: unknown): string {
  let digits = typeof phone === "string" ? phone.replace(/\D/g, "") : "";
  if (digits.length >= 12 && digits.startsWith("55")) digits = digits.slice(2);
  return digits;
}

export interface CustomerInput {
  name?: unknown;
  phone?: unknown;
  email?: unknown;
  address?: unknown;
  neighborhood?: unknown;
  city?: unknown;
  zipCode?: unknown;
  deliveryType: string;
}

/** Nome/telefone/email sempre; entrega exige endereço completo. */
export function validateCustomer(input: CustomerInput): {
  name: string;
  phone: string;
  email: string;
} {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (name.length < 2 || name.length > 120) {
    throw new GateError("Informe seu nome");
  }
  const phone = normalizeBrPhone(input.phone);
  if (!/^\d{10,11}$/.test(phone)) {
    throw new GateError("Informe um telefone válido com DDD");
  }
  const email =
    typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
    throw new GateError("Informe um email válido");
  }
  if (input.deliveryType === "delivery") {
    const address = typeof input.address === "string" ? input.address.trim() : "";
    const neighborhood =
      typeof input.neighborhood === "string" ? input.neighborhood.trim() : "";
    const city = typeof input.city === "string" ? input.city.trim() : "";
    if (address.length < 5) throw new GateError("Informe o endereço de entrega");
    if (!neighborhood) throw new GateError("Informe o bairro de entrega");
    if (!city) throw new GateError("Informe a cidade de entrega");
    const zip =
      typeof input.zipCode === "string" ? input.zipCode.replace(/\D/g, "") : "";
    if (zip && zip.length !== 8) throw new GateError("CEP inválido");
  }
  return { name, phone, email };
}

const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const DAY_KEYS_PT = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];

function parseHourRange(raw: unknown): { open: number; close: number } | null {
  const toMinutes = (value: unknown) => {
    if (typeof value !== "string") return null;
    const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
    if (!match) return null;
    const minutes = Number(match[1]) * 60 + Number(match[2]);
    return minutes >= 0 && minutes <= 24 * 60 ? minutes : null;
  };
  if (typeof raw === "string") {
    const [openRaw, closeRaw] = raw.split("-");
    const open = toMinutes(openRaw);
    const close = toMinutes(closeRaw);
    return open !== null && close !== null ? { open, close } : null;
  }
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    if (obj.closed === true || obj.open === false) return { open: -1, close: -1 };
    const open = toMinutes(obj.open ?? obj.opens ?? obj.from);
    const close = toMinutes(obj.close ?? obj.closes ?? obj.to);
    return open !== null && close !== null ? { open, close } : null;
  }
  return null;
}

/**
 * Horário cadastrado em America/Sao_Paulo. Formato não reconhecido ou
 * dia ausente = sem gate (não inventa fechamento). Faixa que cruza a
 * meia-noite (ex.: 18:00-02:00) é respeitada.
 */
export function isWithinOpeningHours(openingHours: unknown, now = new Date()): boolean {
  if (!openingHours || typeof openingHours !== "object") return true;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const weekday = parts.find((p) => p.type === "weekday")?.value.toLowerCase() || "";
  const dayIndex = DAY_KEYS.findIndex((d) => weekday.startsWith(d));
  if (dayIndex < 0) return true;
  const minutes =
    Number(parts.find((p) => p.type === "hour")?.value || 0) * 60 +
    Number(parts.find((p) => p.type === "minute")?.value || 0);
  const hours = openingHours as Record<string, unknown>;

  const rangeFor = (index: number) =>
    parseHourRange(
      hours[DAY_KEYS[index]] ??
        hours[DAY_KEYS_PT[index]] ??
        hours[String(index)]
    );

  const today = rangeFor(dayIndex);
  if (today) {
    if (today.open === -1) return false;
    if (today.close > today.open && minutes >= today.open && minutes < today.close) return true;
    if (today.close <= today.open && minutes >= today.open) return true; // vira a noite
  }
  const yesterday = rangeFor((dayIndex + 6) % 7);
  if (yesterday && yesterday.close <= yesterday.open && yesterday.open !== -1) {
    if (minutes < yesterday.close) return true;
  }
  // Dia sem faixa cadastrada: sem gate. Com faixa e fora dela: fechado.
  return !today && !yesterday;
}

export function assertStoreGate(params: {
  config: StoreGateConfig;
  deliveryType: string;
  neighborhood?: unknown;
  city?: unknown;
  subtotalCents: number;
  now?: Date;
}): void {
  const { config } = params;
  if (config.isOpen === false) {
    throw new GateError("A loja está fechada no momento", 409);
  }
  if (!isWithinOpeningHours(config.openingHours, params.now)) {
    throw new GateError("A loja está fora do horário de atendimento", 409);
  }
  if (
    config.minOrderCents !== null &&
    config.minOrderCents > 0 &&
    params.subtotalCents < config.minOrderCents
  ) {
    throw new GateError(
      `Pedido mínimo de R$ ${(config.minOrderCents / 100).toFixed(2).replace(".", ",")}`,
      409
    );
  }
  if (params.deliveryType === "delivery" && config.deliveryAreas.length > 0) {
    const neighborhood = normalizeText(params.neighborhood);
    const city = normalizeText(params.city);
    const covered = config.deliveryAreas.some((area) => {
      const areaNeighborhood = normalizeText(area.neighborhood);
      const areaCity = normalizeText(area.city);
      if (areaNeighborhood) {
        return (
          areaNeighborhood === neighborhood &&
          (!areaCity || areaCity === city)
        );
      }
      return !!areaCity && areaCity === city;
    });
    if (!covered) {
      throw new GateError("Ainda não entregamos neste bairro/cidade", 409);
    }
  }
}
