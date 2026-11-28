// Errors that mean the saved room/player is really gone (vs. a hiccup worth retrying).
const DEFINITIVE = ['Няма такава стая', 'Стаята е пълна', 'Това име вече е заето', 'Въведи име (до 20 знака)'];

export const isDefinitiveJoinError = (error: string) => DEFINITIVE.includes(error);
