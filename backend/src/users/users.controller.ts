import { ForbiddenException, Controller, Get, Post, Body, Patch, Param, Req } from '@nestjs/common';
import { UsersService } from './users.service';
import { IsInt, Min } from 'class-validator';
import { IntersectionType } from '@nestjs/mapped-types';
import { CreateTrainerDto } from '../trainers/dto/create-trainer.dto';
import { CreateAdminDto } from './dto/create-admin.dto';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { ParseIntPipe } from '@nestjs/common';
import { Roles } from '../auth/roles.decorator';
import { Role } from '../generated/prisma/enums';

class LinkTrainerDto extends CreateUserDto { @IsInt() @Min(1) trainerId!:number }

class RegisterTrainerDto extends IntersectionType(CreateUserDto, CreateTrainerDto) {}

@Roles(Role.ADMIN)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  create(@Body() createUserDto: CreateUserDto) {
    return this.usersService.create(createUserDto);
  }

  @Post('link-trainer')
  link(@Body() dto:LinkTrainerDto) {
    return this.usersService.create(dto,Role.TRAINER,{},undefined,dto.trainerId);
  }

  @Post('trainers')
  registerTrainer(@Body() dto: RegisterTrainerDto) {
    const {login,password,birthDate,...trainer} = dto;
    return this.usersService.create({login,password}, Role.TRAINER, {}, { ...trainer, birthDate: birthDate ? new Date(birthDate) : null });
  }

  @Patch(':id/demote')
  demote(@Param('id',ParseIntPipe) id:number,@Req() req:{user:{id:number}}) {
    return this.usersService.demote(id,req.user.id);
  }

  @Post('admins')
  createAdmin(@Body() dto: CreateAdminDto,@Req() req:{user:{login:string;trainerId:number|null}}) {
    if(req.user.trainerId!==null && req.user.login!=='studio_admin') throw new ForbiddenException('Создавать администраторов может только штатный администратор');
    return this.usersService.create(dto, Role.ADMIN, {firstName:dto.firstName,lastName:dto.lastName,middleName:dto.middleName,phone:dto.phone});
  }

  @Patch(':id/promote')
  promote(@Param('id', ParseIntPipe) id: number,@Req() req:{user:{id:number}}) {
    return this.usersService.promote(id,req.user.id);
  }

  @Get()
  findAll() {
    return this.usersService.findAll();
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.usersService.findOne(id);
  }

  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() updateUserDto: UpdateUserDto,@Req() req:{user:{id:number}}) {
    return this.usersService.update(id, updateUserDto,req.user.id);
  }

  @Patch(':id/enable')
  enable(@Param('id',ParseIntPipe) id:number,@Req() req:{user:{id:number}}) {
    return this.usersService.enable(id,req.user.id);
  }

  @Patch(':id/disable')
  disable(@Param('id', ParseIntPipe) id: number, @Req() req: {user:{id:number}}) {
    return this.usersService.disable(id, req.user.id);
  }
}
