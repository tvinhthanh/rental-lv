import { AdminOnly, Authenticated, Staff } from '@/common/access/decorators';
import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { PriceListService } from './price-list.service';
import { PriceListQueryDto } from './dto/price-list-query.dto';
import { CreatePriceListDto } from './dto/create-pricelist.dto';
import { UpdatePriceListDto } from './dto/update-pricelist.dto';

@Controller('price-lists')
export class PriceListController {
    constructor(private service: PriceListService) { }

    @Get()
    list(@Query() query: PriceListQueryDto) {
        return this.service.findAll(query);
    }

    @Get(':id')
    detail(@Param('id') id: string) {
        return this.service.findOne(id);
    }

    @AdminOnly()
    @Post()
    create(@Body() dto: CreatePriceListDto) {
        return this.service.create(dto);
    }

    @AdminOnly()
    @Put(':id')
    update(@Param('id') id: string, @Body() dto: UpdatePriceListDto) {
        return this.service.update(id, dto);
    }

    @AdminOnly()
    @Patch(':id/deactivate')
    deactivate(@Param('id') id: string) {
        return this.service.deactivate(id);
    }

    @AdminOnly()
    @Delete(':id')
    delete(@Param('id') id: string) {
        return this.service.delete(id);
    }
}
