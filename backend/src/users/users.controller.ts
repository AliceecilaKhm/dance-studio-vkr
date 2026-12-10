import { Controller, Get, Post, Body, Patch, Param, Req } from '@nestjs/common';
import { UsersService } from './users.service';
import { CreateAdminDto } from './dto/create-admin.dto';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { ParseIntPipe } from '@nestjs/common';
import { Roles } from '../auth/roles.decorator';
import { Role } from '../generated/prisma/enums';

@Roles(Role.ADMIN)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  create(@Body() createUserDto: CreateUserDto) {
    return this.usersService.create(createUserDto);
  }

  @Post('admins')
  createAdmin(@Body() dto: CreateAdminDto) {
    return this.usersService.create(dto, Role.ADMIN, {firstName:dto.firstName,lastName:dto.lastName,middleName:dto.middleName,phone:dto.phone});
  }

  @Patch(':id/promote')
  promote(@Param('id', ParseIntPipe) id: number) {
    return this.usersService.promote(id);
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
  update(@Param('id', ParseIntPipe) id: number, @Body() updateUserDto: UpdateUserDto) {
    return this.usersService.update(id, updateUserDto);
  }

  @Patch(':id/disable')
  disable(@Param('id', ParseIntPipe) id: number, @Req() req: {user:{id:number}}) {
    return this.usersService.disable(id, req.user.id);
  }
}
