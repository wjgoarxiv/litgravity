// The words that stand for "it works" on the status card and on the card in Tern while no stage or tool says more
// (`litgravity config spinner on|off`). All have eight letters, so one takes the place of another and nothing moves.

export const FIRE_WORDS = Object.freeze(['KINDLING', 'SPARKING', 'SMELTING', 'IGNITING', 'TOASTING', 'ERUPTING', 'ROASTING', 'CHARRING', 'TORCHING']);

/** The word of this moment (ms): another one every ten seconds. */
export const fireWord = (at) => FIRE_WORDS[Math.floor(at / 10_000) % FIRE_WORDS.length];
