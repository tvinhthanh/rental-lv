import { AdminOnly, Authenticated, Staff } from '@/common/access/decorators';
import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { PageService } from './page.service';
import { PageQueryDto } from './dto/page-query.dto';
import { CreatePageDto } from './dto/create-page.dto';
import { UpdatePageDto } from './dto/update-page.dto';

@Controller('pages')
export class PageController {
    constructor(private service: PageService) { }

    /** Admin: drafts included. Declared before ':id' so "admin" is not taken for an id. */
    @AdminOnly()
    @Get('admin')
    adminList(@Query() query: PageQueryDto) {
        return this.service.findAll(query, { includeDrafts: true });
    }

    @AdminOnly()
    @Get('admin/:id')
    adminDetail(@Param('id') id: string) {
        return this.service.findOne(id, { includeDrafts: true });
    }

    /** Public: published pages only. */
    @Get()
    list(@Query() query: PageQueryDto) {
        return this.service.findAll(query);
    }

    @Get(':id')
    detail(@Param('id') id: string) {
        return this.service.findOne(id);
    }

    @AdminOnly()
    @Post()
    create(@Body() dto: CreatePageDto) {
        return this.service.create(dto);
    }

    @AdminOnly()
    @Put(':id')
    update(@Param('id') id: string, @Body() dto: UpdatePageDto) {
        return this.service.update(id, dto);
    }

    @AdminOnly()
    @Delete(':id')
    delete(@Param('id') id: string) {
        return this.service.delete(id);
    }
}
