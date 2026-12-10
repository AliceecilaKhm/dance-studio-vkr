import { OmitType, PartialType } from '@nestjs/mapped-types';
import { CreateChildDto } from './create-child.dto';

export class UpdateChildDto extends PartialType(OmitType(CreateChildDto, ['parents', 'parentIds'] as const), { skipNullProperties: false }) {}
