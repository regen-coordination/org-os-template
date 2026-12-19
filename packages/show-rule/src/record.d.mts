export const KEPT_AMOUNT: 'its title states an amount of money'
export const KEPT_NAMED: 'it names somebody on the people list, a handle or a word that must never show'
export function recordProblem(record: Record<string, unknown>, ctx?: { finder?: ((text: string | undefined) => boolean) | null }): string | null
