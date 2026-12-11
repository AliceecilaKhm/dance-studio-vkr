import { BadRequestException } from '@nestjs/common';
import type { ValidationError } from 'class-validator';

const labels:Record<string,string> = {firstName:'Имя',lastName:'Фамилия',middleName:'Отчество',phone:'Телефон',email:'Электронная почта',login:'Логин',password:'Пароль',birthDate:'Дата рождения',heightCm:'Рост',shoeSize:'Размер обуви',specialization:'Специализация',groupId:'Группа',messengerId:'Мессенджер',due:'Срок',name:'Название'};

export function validationException(errors: ValidationError[]) {
  function describe(error: ValidationError, parent = ''):string[] {
    const prefix = /^\d+$/.test(error.property) && parent === 'Родитель' ? 'Родитель '+(Number(error.property)+1) : parent;
    const constraints = Object.values(error.constraints ?? {});
    const message = constraints.find(text=>/[А-Яа-яЁё]/.test(text)) ?? (labels[error.property] ? 'Проверьте поле «'+labels[error.property]+'»' : 'Проверьте введённые данные');
    return [...(constraints.length ? [(prefix ? prefix+' · ' : '')+message] : []),
      ...(error.children ?? []).flatMap(child=>describe(child,error.property==='parents'?'Родитель':prefix))];
  }
  return new BadRequestException(errors.flatMap(error=>describe(error)));
}
