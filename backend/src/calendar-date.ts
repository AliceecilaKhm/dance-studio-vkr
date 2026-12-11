import { ValidateBy } from 'class-validator';

export function CalendarDate(birth = false) {
  return ValidateBy({name:'calendarDate',validator:{
    validate(value:unknown) {
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const date = new Date(value+'T00:00:00Z');
      if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10)!==value) return false;
      const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(new Date());
      return birth ? value >= '1901-01-01' && value <= today : value >= '1900-01-01';
    },
    defaultMessage:()=>birth?'Дата рождения должна быть после 1900 года и не позже сегодняшнего дня':'Введите существующую дату с четырёхзначным годом от 1900'
  }});
}
