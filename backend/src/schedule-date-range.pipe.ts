import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

@Injectable()
export class ScheduleDateRangePipe implements PipeTransform {
  transform(value: unknown) {
    if (value && typeof value === 'object') {
      for (const field of ['date','lessonDate','startsOn','repeatUntil']) {
        const date = (value as Record<string,unknown>)[field];
        if (typeof date === 'string' && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < '1900-01-01')) {
          throw new BadRequestException('Укажите дату с четырёхзначным годом от 1900');
        }
      }
    }
    return value;
  }
}
