export const phonePattern = String.raw`(?:\+7|8)(?:[ \(\)\-]*[0-9]){10}`
export const todayInStudio = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(new Date())

export const personPattern = String.raw`\p{L}+(?:[ ’'‐\-]\p{L}+)*`
export const phoneHint = 'Формат телефона: +79991234567'
export const nameHint = 'Введите имя буквами. Можно использовать пробел, апостроф или дефис.'
