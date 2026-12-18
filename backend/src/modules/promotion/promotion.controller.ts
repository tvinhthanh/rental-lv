import { AdminOnly } from '@/common/access/decorators';
import { AuthUser, isStaff } from '@/common/access/access';
import { Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { PromotionService } from './promotion.service';
import { PromotionQueryDto } from './dto/promotion-query.dto';
import { CreatePromotionDto } from './dto/create-promotion.dto';
import { UpdatePromotionDto } from './dto/update-promotion.dto';
import { OptionalJwtAuthGuard } from './optional-jwt.guard';

@Controller('promotions')
export class PromotionController {
    constructor(private service: PromotionService) { }

    /**
     * Staff see every promotion with its usage counters. Everyone else (anonymous or customer)
     * only sees promotions usable today, with the fields a customer needs.
     */
    @Get()
    @UseGuards(OptionalJwtAuthGuard)
    list(@Query() query: PromotionQueryDto, @CurrentUser() user?: AuthUser | null) {
        if (isStaff(user)) return this.service.findAll(query);
        return this.service.findPublic(query);
    }

    @Get(':id')
    @UseGuards(OptionalJwtAuthGuard)
    detail(@Param('id') id: string, @CurrentUser() user?: AuthUser | null) {
        if (isStaff(user)) return this.service.findOne(id);
        return this.service.findOnePublic(id);
    }

    @AdminOnly()
    @Post()
    create(@Body() dto: CreatePromotionDto, @CurrentUser() user: AuthUser) {
        return this.service.create(dto, user?.id);
    }

    @AdminOnly()
    @Put(':id')
    update(@Param('id') id: string, @Body() dto: UpdatePromotionDto, @CurrentUser() user: AuthUser) {
        return this.service.update(id, dto, user?.id);
    }

    @AdminOnly()
    @Delete(':id')
    delete(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        return this.service.delete(id, user?.id);
    }
}
