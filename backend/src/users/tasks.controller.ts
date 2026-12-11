import { CalendarDate } from '../calendar-date';
import { Delete, HttpCode, Put, Query, Body, Controller, Get, NotFoundException, Param, Patch, Post, Req } from '@nestjs/common';
import { MaxLength, IsBoolean, IsDateString, IsInt, IsString, Matches, Max, Min, ValidateIf } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';

class CompletionDto {
  @IsBoolean() done!: boolean;
}

class NoteKey {
  @IsString() @Matches(/\S/) @MaxLength(200) occurrence!: string;
}
class NoteDto extends NoteKey {
  @IsString() text!: string;
}

class TaskDto extends CompletionDto {
  @IsString() @Matches(/^[\w-]{1,128}$/) id!: string;
  @IsString() @Matches(/\S/) title!: string;
  @ValidateIf((_, value) => value !== '') @Matches(/^\d{4}-\d{2}-\d{2}$/) @CalendarDate() @IsDateString({strict:true}) due!: string;
  @IsInt() @Min(0) @Max(253402300799999) created!: number;
}

class EditTaskDto {
  @IsString() @Matches(/\S/) title!: string;
  @ValidateIf((_, value) => value !== '') @Matches(/^\d{4}-\d{2}-\d{2}$/) @CalendarDate() @IsDateString({strict:true}) due!: string;
}

type Session = { user: { id: number } };

@Controller('me/tasks')
export class TasksController {
  constructor(private readonly db: PrismaService) {}

  @Get()
  async list(@Req() req: Session) {
    const rows = await this.db.task.findMany({where: {accountId: req.user.id, deleted:false}, omit:{deleted:true}});
    return rows.map(row => ({...row, created: row.created.getTime()}));
  }

  @Post()
  async create(@Req() req: Session, @Body() dto: TaskDto) {
    // A retry or a second browser import must preserve the existing server copy.
    return this.db.task.createMany({data: [{...dto, accountId: req.user.id, created: new Date(dto.created)}], skipDuplicates: true});
  }

  @Get('lesson-note')
  note(@Req() req: Session, @Query() query: NoteKey) {
    return this.db.lessonNote.findUnique({where:{accountId_occurrence:{accountId:req.user.id,occurrence:query.occurrence}}}).then(note => ({text:note?.text ?? null}));
  }

  @Post('lesson-note/import')
  importNote(@Req() req: Session, @Body() dto: NoteDto) {
    return this.db.lessonNote.createMany({data:[{accountId:req.user.id,...dto}],skipDuplicates:true});
  }

  @Put('lesson-note')
  saveNote(@Req() req: Session, @Body() dto: NoteDto) {
    const key = {accountId:req.user.id, occurrence:dto.occurrence};
    return this.db.lessonNote.upsert({where:{accountId_occurrence:key},create:{...key,text:dto.text},update:{text:dto.text}});
  }

  @Put(':id')
  async edit(@Req() req: Session, @Param('id') id: string, @Body() dto: EditTaskDto) {
    const result = await this.db.task.updateMany({where:{accountId:req.user.id,id,deleted:false},data:{title:dto.title.trim(),due:dto.due}});
    if (!result.count) throw new NotFoundException('Задача не найдена');
    return result;
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Req() req: Session, @Param('id') id: string) {
    // Keep the key so another browser cannot import the deleted task again.
    const result = await this.db.task.updateMany({where:{accountId:req.user.id,id},data:{deleted:true,title:'',due:''}});
    if (!result.count) throw new NotFoundException('Задача не найдена');
  }

  @Patch(':id')
  async complete(@Req() req: Session, @Param('id') id: string, @Body() dto: CompletionDto) {
    const result = await this.db.task.updateMany({where: {accountId: req.user.id, id, deleted:false}, data: {done: dto.done}});
    if (!result.count) throw new NotFoundException('Задача не найдена');
    return result;
  }
}
