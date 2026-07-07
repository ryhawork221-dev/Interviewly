import type { BotProfileDetail } from "../../types";

export const ADP_PROFILE_INPUTS = {
  guestFirstName: "guestFirstName",
  guestLastName: "guestLastName",
  guestEmail: "guestEmail",
  guestPhone: "login_view_phone",
  personalFirstName: "personalInfomationFirstName",
  personalLastName: "personalInfomationLastName",
  personalEmail: "personalInfomationEmail",
  personalMobile: "personalInfomationMobileNumberError",
  personalHomePhone: "personalInfomationMobileNumberErrorMessage",
  addressLine1: "PersonalAddress_address_line1",
  addressLine2: "PersonalAddress_address_line2",
  city: "PersonalAddress_city",
  state: "PersonalAddress_state",
  postalCode: "PersonalAddress_postalCode",
  country: "PersonalAddress_country",
  county: "PersonalAddress_county",
} as const;

const PROFILE_IDS = new Set<string>(Object.values(ADP_PROFILE_INPUTS));

export function isProfileFieldId(id: string): boolean {
  return PROFILE_IDS.has(id);
}

function digitsOnly(phone: string): string {
  return phone.replace(/\D/g, "");
}

/** US phone for ADP PhoneInput — digits after country code. */
export function formatAdpPhone(phone: string): string {
  const digits = digitsOnly(phone);
  if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1);
  if (digits.length === 10) return digits;
  return digits;
}

export function profileFullName(profile: BotProfileDetail): string {
  return [profile.firstName?.trim(), profile.lastName?.trim()].filter(Boolean).join(" ");
}

export function buildProfileValues(profile: BotProfileDetail): Record<string, string> {
  const values: Record<string, string> = {};
  if (profile.firstName?.trim()) {
    values[ADP_PROFILE_INPUTS.guestFirstName] = profile.firstName.trim();
    values[ADP_PROFILE_INPUTS.personalFirstName] = profile.firstName.trim();
  }
  if (profile.lastName?.trim()) {
    values[ADP_PROFILE_INPUTS.guestLastName] = profile.lastName.trim();
    values[ADP_PROFILE_INPUTS.personalLastName] = profile.lastName.trim();
  }
  if (profile.email?.trim()) {
    values[ADP_PROFILE_INPUTS.guestEmail] = profile.email.trim();
    values[ADP_PROFILE_INPUTS.personalEmail] = profile.email.trim();
  }
  if (profile.phone?.trim()) {
    const phone = formatAdpPhone(profile.phone);
    values[ADP_PROFILE_INPUTS.guestPhone] = phone;
    values[ADP_PROFILE_INPUTS.personalMobile] = phone;
    values[ADP_PROFILE_INPUTS.personalHomePhone] = phone;
  }
  if (profile.addressLine1?.trim()) values[ADP_PROFILE_INPUTS.addressLine1] = profile.addressLine1.trim();
  if (profile.city?.trim()) values[ADP_PROFILE_INPUTS.city] = profile.city.trim();
  if (profile.state?.trim()) values[ADP_PROFILE_INPUTS.state] = profile.state.trim();
  if (profile.zipCode?.trim()) values[ADP_PROFILE_INPUTS.postalCode] = profile.zipCode.trim();
  if (profile.county?.trim()) values[ADP_PROFILE_INPUTS.county] = profile.county.trim();
  return values;
}
