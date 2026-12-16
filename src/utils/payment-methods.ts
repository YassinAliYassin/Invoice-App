/** Ways a customer can pay. Labels are stored on the payment record. */
export const PAYMENT_METHODS = [
  'EcoCash',
  'InnBucks',
  'ZIPIT',
  'Bank transfer',
  'Cash',
  'Mukuru',
] as const;

export type PaymentMethodName = (typeof PAYMENT_METHODS)[number];
