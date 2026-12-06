import { LessonStatus } from '../generated/prisma/enums';

// The Date and Time fields represent local calendar values in Moscow.
export function groupStatus(date: string, endTime: string, status: LessonStatus = 'PLANNED') {
  if (status !== 'PLANNED') return status;
  return Date.now() >= Date.parse(date + 'T' + endTime + ':00+03:00') ? LessonStatus.COMPLETED : status;
}
