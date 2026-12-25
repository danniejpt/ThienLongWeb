export function normalizeZaloPhoneNumber(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 40 || !/^[+\d\s.-]+$/.test(value)) return;
  const phone = value.replace(/[\s.-]/g, "").replace(/^\+?84/, "0");
  if (/^0[35789]\d{8}$/.test(phone)) return phone;
}
