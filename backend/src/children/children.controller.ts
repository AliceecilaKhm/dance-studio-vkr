import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ChildrenService } from './children.service';
import { PartialType } from '@nestjs/mapped-types';
import { ParentContactDto, CreateChildDto } from './dto/create-child.dto';
import { UpdateChildDto } from './dto/update-child.dto';
import { ListChildrenQueryDto } from './dto/list-children-query.dto';
import { Roles } from '../auth/roles.decorator';
import { Role } from '../generated/prisma/enums';

class UpdateParentDto extends PartialType(ParentContactDto,{skipNullProperties:false}) {}

@Controller('children')
export class ChildrenController {
  constructor(private readonly childrenService: ChildrenService) {}

  @Post()
  @Roles(Role.ADMIN)
  create(@Body() dto: CreateChildDto) {
    return this.childrenService.create(dto);
  }

  @Get()
  findAll(@Query() query: ListChildrenQueryDto) {
    return this.childrenService.findAll(query);
  }

  @Get('parents')
  @Roles(Role.ADMIN)
  parentDirectory() {
    return this.childrenService.parentDirectory();
  }

  @Patch('parents/:id')
  @Roles(Role.ADMIN)
  updateParent(@Param('id', ParseIntPipe) id:number,@Body() dto:UpdateParentDto) {
    return this.childrenService.updateParent(id,dto);
  }

  @Get(':id/parents')
  parents(@Param('id', ParseIntPipe) id: number) {
    return this.childrenService.parents(id);
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.childrenService.findOne(id);
  }

  @Patch(':id')
  @Roles(Role.ADMIN)
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateChildDto) {
    return this.childrenService.update(id, dto);
  }
}
