export const AUTO_RONG_VIET_VOUCHER_ID = 39000001;
export const AUTO_RONG_VIET_VOUCHER_NAME = "Phiếu Sử Dụng Auto Rồng Việt 1 Tháng";
export const AUTO_RONG_VIET_VOUCHER_PENDING = "Đang đợi trao giải vào số Zalo";
export const AUTO_RONG_VIET_VOUCHER_SERIALS = [1, 2] as const;
export const HOA_DANG_VOUCHER_SERIAL = 3;
export const HOA_DANG_VOUCHER_DROP_PERCENT = 3;
export const BACH_LAM_HY_VOUCHER_DROP_PERCENT = 6;
export type AutoRongVietVoucherSerial = (typeof AUTO_RONG_VIET_VOUCHER_SERIALS)[number] | typeof HOA_DANG_VOUCHER_SERIAL;
export const isAutoRongVietVoucherSerial = (value: number): value is AutoRongVietVoucherSerial =>
  value === HOA_DANG_VOUCHER_SERIAL || AUTO_RONG_VIET_VOUCHER_SERIALS.some(serial => serial === value);

export type AutoRongVietVoucherDrop = {
  itemId: typeof AUTO_RONG_VIET_VOUCHER_ID;
  quantity: 1;
  voucherSerial: AutoRongVietVoucherSerial;
};
