/** Fields that are always left to the user. Shared by the agent and by the part that watches a page, so neither ever sees what is in them. */
export const PRIVATE_WORDS = String.raw`password|passcode|\botp\b|one.time|\bpin\b(?!.?code)|\bcvv\b|\bcvc\b|card number|debit card|credit card|expiry|aadha+r|\bpan\b|account number|\bupi\b|ifsc|captcha|verification code|security code|digit code`;
