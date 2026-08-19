export const VEHICLE_TYPES = [
  "bike",
  "car",
  "auto",
  "loading",
  "truck",
] as const;

export type VehicleType = (typeof VEHICLE_TYPES)[number];

export const PRICING_LIMITS = {
  baseFare: { min: 20, max: 5000 },
  pricePerKm: { min: 1, max: 500 },
  waitingCharge: { min: 0, max: 100 },
} as const;

const VEHICLE_NUMBER_REGEX = /^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$/;
const SWIFT_BIC_REGEX = /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}(?:[A-Z0-9]{3})?$/;
const BANK_ACCOUNT_REGEX = /^[A-Z0-9]{8,34}$/;
const E164_MOBILE_REGEX = /^\+[1-9]\d{7,14}$/;

export const normalizeVehicleNumber = (value: string) =>
  value.trim().toUpperCase().replace(/[\s-]/g, "");

export const normalizeBankAccount = (value: string) =>
  value.trim().toUpperCase().replace(/[\s-]/g, "");

export const normalizeSwiftBic = (value: string) =>
  value.trim().toUpperCase().replace(/\s/g, "");

export const normalizeMobileNumber = (value: string) =>
  value.trim().replace(/[\s().-]/g, "");

export const isVehicleType = (value: string): value is VehicleType =>
  VEHICLE_TYPES.includes(value as VehicleType);

export const isVehicleNumberValid = (value: string) =>
  VEHICLE_NUMBER_REGEX.test(normalizeVehicleNumber(value));

export const isVehicleModelValid = (value: string) => {
  const length = value.trim().length;
  return length >= 2 && length <= 80;
};

export const isAccountHolderValid = (value: string) => {
  const length = value.trim().length;
  return length >= 3 && length <= 100;
};

export const isBankAccountValid = (value: string) =>
  BANK_ACCOUNT_REGEX.test(normalizeBankAccount(value));

export const isSwiftBicValid = (value: string) =>
  SWIFT_BIC_REGEX.test(normalizeSwiftBic(value));

export const isMobileNumberValid = (value: string) =>
  E164_MOBILE_REGEX.test(normalizeMobileNumber(value));

const isAmountWithin = (
  value: unknown,
  limits: { min: number; max: number },
) =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  value >= limits.min &&
  value <= limits.max &&
  Math.abs(Math.round(value * 100) - value * 100) < 1e-8;

export const isBaseFareValid = (value: unknown) =>
  isAmountWithin(value, PRICING_LIMITS.baseFare);

export const isPricePerKmValid = (value: unknown) =>
  isAmountWithin(value, PRICING_LIMITS.pricePerKm);

export const isWaitingChargeValid = (value: unknown) =>
  isAmountWithin(value, PRICING_LIMITS.waitingCharge);

export const normalizePrice = (value: number) => Math.round(value * 100) / 100;

export const ACCEPTED_DOCUMENT_TYPES = [
  "application/pdf",
  "image/heic",
  "image/heif",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type AcceptedDocumentType = (typeof ACCEPTED_DOCUMENT_TYPES)[number];

export const ACCEPTED_DOCUMENT_INPUT = [
  ...ACCEPTED_DOCUMENT_TYPES,
  ".heic",
  ".heif",
].join(",");

export const MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024;
