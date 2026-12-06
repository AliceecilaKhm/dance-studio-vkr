import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Roles } from '../auth/roles.decorator';
import { Role } from '../generated/prisma/enums';
import { BillingService, type Actor } from './billing.service';
import {
  CreatePaymentDto,
  CreateSubscriptionDto,
  CreateTariffDto,
  SubscriptionQuery,
  UpdateSubscriptionDto,
  UpdateTariffDto,
} from './billing.dto';

@Controller()
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get('tariffs')
  tariffs(@Req() req: { user: Actor }) {
    return this.billing.tariffs(req.user);
  }

  @Post('tariffs')
  createTariff(@Req() req: { user: Actor }, @Body() dto: CreateTariffDto) {
    return this.billing.createTariff(req.user, dto);
  }

  @Patch('tariffs/:id')
  updateTariff(@Req() req: { user: Actor },
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTariffDto,
  ) {
    return this.billing.updateTariff(req.user, id, dto);
  }

  @Get('subscriptions')
  subscriptions(
    @Req() req: { user: Actor },
    @Query() query: SubscriptionQuery,
  ) {
    return this.billing.list(req.user, query);
  }

  @Post('subscriptions')
  create(@Req() req: { user: Actor }, @Body() dto: CreateSubscriptionDto) {
    return this.billing.create(req.user, dto);
  }

  @Roles(Role.ADMIN)
  @Post('subscriptions/generate-month')
  generate() {
    return this.billing.generateMonth();
  }

  @Roles(Role.ADMIN)
  @Get('subscriptions/debts')
  debts(@Req() req: { user: Actor }, @Query() query: SubscriptionQuery) {
    return this.billing.list(req.user, query, true);
  }

  @Get('subscriptions/:id')
  detail(@Req() req: { user: Actor }, @Param('id', ParseIntPipe) id: number) {
    return this.billing.detail(req.user, id);
  }

  @Patch('subscriptions/:id')
  update(
    @Req() req: { user: Actor },
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateSubscriptionDto,
  ) {
    return this.billing.update(req.user, id, dto);
  }

  @Post('subscriptions/:id/payments')
  pay(@Req() req: { user: Actor }, @Param('id', ParseIntPipe) id: number, @Body() dto: CreatePaymentDto) {
    return this.billing.pay(req.user, id, dto);
  }

  @Get('subscriptions/:id/payments')
  payments(@Req() req: { user: Actor }, @Param('id', ParseIntPipe) id: number) {
    return this.billing.payments(req.user, id);
  }
}
