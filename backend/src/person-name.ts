import { Matches } from 'class-validator';

export const PersonName = () => Matches(/^\p{L}+(?:[ ’'‐-]\p{L}+)*$/u, {
  message: 'В ФИО допустимы только буквы, пробел, апостроф и дефис',
});
