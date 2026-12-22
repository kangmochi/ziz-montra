export type IntegerLike = bigint | string | number;
export type DecimalLike = string | number;

export interface Rational {
  numerator: bigint;
  denominator: bigint;
}

export interface DecimalFormatOptions {
  /** Display rounding only. Omit for an exact, unrounded decimal string. */
  maxFractionDigits?: number;
  group?: boolean;
}

const MAX_DECIMALS = 1_000;

export function assertDecimals(decimals: number, label = "decimals"): void {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > MAX_DECIMALS) {
    throw new RangeError(`${label} must be an integer between 0 and ${MAX_DECIMALS}`);
  }
}

/** Convert an integer without ever passing through an unsafe IEEE-754 number. */
export function toBigIntExact(value: IntegerLike, label = "value"): bigint {
  if (typeof value === "bigint") return value;
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) {
      throw new RangeError(`${label} must be a safe integer; use a string or bigint`);
    }
    return BigInt(value);
  }
  if (typeof value === "string" && /^[+-]?\d+$/.test(value.trim())) {
    return BigInt(value.trim());
  }
  throw new TypeError(`${label} must be an integer string, bigint, or safe integer`);
}

export function pow10(decimals: number): bigint {
  assertDecimals(decimals);
  return 10n ** BigInt(decimals);
}

export function bigIntToSafeNumber(value: IntegerLike, label = "value"): number {
  const parsed = toBigIntExact(value, label);
  const converted = Number(parsed);
  if (!Number.isSafeInteger(converted) || BigInt(converted) !== parsed) {
    throw new RangeError(`${label} exceeds the safe JavaScript integer range`);
  }
  return converted;
}

export function sumBigInt(values: readonly IntegerLike[]): bigint {
  return values.reduce<bigint>((total, value) => total + toBigIntExact(value), 0n);
}

export function minBigInt(a: IntegerLike, b: IntegerLike): bigint {
  const left = toBigIntExact(a);
  const right = toBigIntExact(b);
  return left < right ? left : right;
}

export function maxBigInt(a: IntegerLike, b: IntegerLike): bigint {
  const left = toBigIntExact(a);
  const right = toBigIntExact(b);
  return left > right ? left : right;
}

function gcd(a: bigint, b: bigint): bigint {
  let left = a < 0n ? -a : a;
  let right = b < 0n ? -b : b;
  while (right !== 0n) {
    const next = left % right;
    left = right;
    right = next;
  }
  return left || 1n;
}

export function normalizeRational(value: Rational): Rational {
  if (value.denominator === 0n) throw new RangeError("denominator cannot be zero");
  const denominatorNegative = value.denominator < 0n;
  const numerator = denominatorNegative ? -value.numerator : value.numerator;
  const denominator = denominatorNegative ? -value.denominator : value.denominator;
  const divisor = gcd(numerator, denominator);
  return { numerator: numerator / divisor, denominator: denominator / divisor };
}

/**
 * Parse a decimal (including exponent notation) as an exact rational. A
 * JavaScript number is accepted only as the decimal representation already
 * supplied by the caller; wei inputs should always use strings or bigints.
 */
export function decimalToRational(value: DecimalLike): Rational {
  const text = String(value).trim();
  const match = /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:[eE]([+-]?\d+))?$/.exec(text);
  if (!match) throw new TypeError(`invalid decimal string: ${text}`);

  const sign = match[1] === "-" ? -1n : 1n;
  const integer = match[2] ?? "";
  const fraction = match[3] ?? match[4] ?? "";
  const exponentText = match[5] ?? "0";
  const exponent = Number(exponentText);
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > MAX_DECIMALS) {
    throw new RangeError("decimal exponent is too large");
  }

  const digits = `${integer}${fraction}` || "0";
  let numerator = sign * BigInt(digits);
  const scale = fraction.length - exponent;
  let denominator = 1n;
  if (scale >= 0) {
    denominator = pow10(scale);
  } else {
    numerator *= pow10(-scale);
  }
  return normalizeRational({ numerator, denominator });
}

export const rationalFromDecimal = decimalToRational;

/** Exact decimal-to-base-unit conversion; precision loss is rejected. */
export function decimalToBaseUnits(value: DecimalLike, decimals: number): bigint {
  assertDecimals(decimals);
  const rational = decimalToRational(value);
  const scaledNumerator = rational.numerator * pow10(decimals);
  const quotient = scaledNumerator / rational.denominator;
  if (scaledNumerator % rational.denominator !== 0n) {
    throw new RangeError(`${String(value)} has more precision than ${decimals} decimals`);
  }
  return quotient;
}

export const parseDecimalToBigInt = decimalToBaseUnits;
export const stringToBaseUnits = decimalToBaseUnits;

/** Exact base-unit-to-decimal conversion, with no Number intermediate. */
export function bigIntToDecimalString(
  value: IntegerLike,
  decimals: number,
  trimTrailingZeros = true,
): string {
  assertDecimals(decimals);
  const parsed = toBigIntExact(value);
  const negative = parsed < 0n;
  const absolute = negative ? -parsed : parsed;
  if (decimals === 0) return `${negative ? "-" : ""}${absolute.toString()}`;

  const digits = absolute.toString().padStart(decimals + 1, "0");
  const integer = digits.slice(0, -decimals);
  let fraction = digits.slice(-decimals);
  if (trimTrailingZeros) fraction = fraction.replace(/0+$/, "");
  const result = fraction ? `${integer}.${fraction}` : integer;
  return negative && result !== "0" ? `-${result}` : result;
}

export const baseUnitsToDecimal = bigIntToDecimalString;

export function addRational(a: Rational, b: Rational): Rational {
  const left = normalizeRational(a);
  const right = normalizeRational(b);
  return normalizeRational({
    numerator: left.numerator * right.denominator + right.numerator * left.denominator,
    denominator: left.denominator * right.denominator,
  });
}

export function sumRational(values: readonly Rational[]): Rational {
  return values.reduce((total, value) => addRational(total, value), { numerator: 0n, denominator: 1n });
}

/** Value of balance / 10^decimals * usd as an exact rational. */
export function rationalFromBaseUnitsAndPrice(
  balance: IntegerLike,
  decimals: number,
  usd: DecimalLike,
): Rational {
  const amount = toBigIntExact(balance, "balance");
  const price = decimalToRational(usd);
  return normalizeRational({
    numerator: amount * price.numerator,
    denominator: price.denominator * pow10(decimals),
  });
}

/**
 * Render a rational exactly when its denominator terminates. If
 * maxFractionDigits is supplied, this is explicitly display rounding (half up)
 * and must not be used for wei accounting.
 */
export function rationalToDecimalString(
  value: Rational,
  maxFractionDigits?: number,
): string {
  const rational = normalizeRational(value);
  const negative = rational.numerator < 0n;
  const numerator = negative ? -rational.numerator : rational.numerator;
  const denominator = rational.denominator;
  let scale: number;
  let scaled: bigint;

  if (maxFractionDigits === undefined) {
    let remainderDenominator = denominator;
    let twos = 0;
    let fives = 0;
    while (remainderDenominator % 2n === 0n) {
      remainderDenominator /= 2n;
      twos += 1;
    }
    while (remainderDenominator % 5n === 0n) {
      remainderDenominator /= 5n;
      fives += 1;
    }
    if (remainderDenominator !== 1n) {
      throw new RangeError("rational has no terminating decimal representation");
    }
    scale = Math.max(twos, fives);
    assertDecimals(scale, "decimal scale");
    scaled = (numerator * pow10(scale)) / denominator;
  } else {
    assertDecimals(maxFractionDigits, "maxFractionDigits");
    scale = maxFractionDigits;
    const scaledNumerator = numerator * pow10(scale);
    const quotient = scaledNumerator / denominator;
    const remainder = scaledNumerator % denominator;
    scaled = quotient + (remainder * 2n >= denominator ? 1n : 0n);
  }

  const digits = scaled.toString().padStart(scale + 1, "0");
  const integer = scale === 0 ? digits : digits.slice(0, -scale);
  let fraction = scale === 0 ? "" : digits.slice(-scale);
  fraction = fraction.replace(/0+$/, "");
  const result = fraction ? `${integer}.${fraction}` : integer;
  return negative && result !== "0" ? `-${result}` : result;
}

/** Number conversion is intended only for display/API boundaries, not wei math. */
export function rationalToNumber(value: Rational): number {
  const rational = normalizeRational(value);
  const numerator = Number(rational.numerator);
  const denominator = Number(rational.denominator);
  if (Number.isFinite(numerator) && Number.isFinite(denominator) && denominator !== 0) {
    return numerator / denominator;
  }
  return Number(rationalToDecimalString(rational, 36));
}

function groupDecimal(value: string): string {
  const negative = value.startsWith("-");
  const unsigned = negative ? value.slice(1) : value;
  const [integer, fraction] = unsigned.split(".");
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${grouped}${fraction ? `.${fraction}` : ""}`;
}

function formatOptions(options?: number | DecimalFormatOptions): DecimalFormatOptions {
  return typeof options === "number" ? { maxFractionDigits: options } : (options ?? {});
}

/** Format wei/base units without a floating-point intermediate. */
export function formatWei(
  value: IntegerLike,
  decimals = 18,
  options?: number | DecimalFormatOptions,
): string {
  const settings = formatOptions(options);
  const exact = bigIntToDecimalString(value, decimals);
  const formatted = settings.maxFractionDigits === undefined
    ? exact
    : rationalToDecimalString(decimalToRational(exact), settings.maxFractionDigits);
  return settings.group ? groupDecimal(formatted) : formatted;
}

/** Format token units and optionally append a symbol, e.g. "1.5 USDC". */
export function formatTokenUnits(
  value: IntegerLike,
  decimals = 18,
  symbolOrOptions: string | DecimalFormatOptions = "",
  options?: number | DecimalFormatOptions,
): string {
  const symbol = typeof symbolOrOptions === "string" ? symbolOrOptions : "";
  const settings = formatOptions(
    typeof symbolOrOptions === "string" ? options : symbolOrOptions,
  );
  const formatted = formatWei(value, decimals, settings);
  return symbol ? `${formatted} ${symbol}` : formatted;
}

/** Format a USD display value; null means unknown, not zero. */
export function formatUsd(
  value: DecimalLike | null | undefined,
  options?: number | { maximumFractionDigits?: number; minimumFractionDigits?: number },
): string {
  if (value === null || value === undefined || value === "") return "—";
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) throw new TypeError("USD value must be finite");
  const settings = typeof options === "number" ? { maximumFractionDigits: options } : (options ?? {});
  const smallValue = numeric !== 0 && Math.abs(numeric) < 0.01;
  const maximumFractionDigits = settings.maximumFractionDigits ?? (smallValue ? 6 : 2);
  const minimumFractionDigits = settings.minimumFractionDigits ?? Math.min(2, maximumFractionDigits);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits,
    maximumFractionDigits,
  }).format(numeric);
}
