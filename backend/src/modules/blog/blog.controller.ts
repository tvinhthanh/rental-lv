import { AdminOnly, Authenticated, Staff } from '@/common/access/decorators';
import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { BlogService } from './blog.service';
import { BlogCategoryQueryDto } from './dto/blog-category-query.dto';
import { CreateBlogCategoryDto } from './dto/create-blog-category.dto';
import { UpdateBlogCategoryDto } from './dto/update-blog-category.dto';
import { BlogPostQueryDto } from './dto/blog-post-query.dto';
import { CreateBlogPostDto } from './dto/create-blog-post.dto';
import { UpdateBlogPostDto } from './dto/update-blog-post.dto';

@Controller('blog')
export class BlogController {
    constructor(private service: BlogService) { }

    // ====== CATEGORIES ======
    @Get('categories')
    listCategories(@Query() query: BlogCategoryQueryDto) {
        return this.service.listCategories(query);
    }

    @Get('categories/:id')
    categoryDetail(@Param('id') id: string) {
        return this.service.getCategory(id);
    }

    @AdminOnly()
    @Post('categories')
    createCategory(@Body() dto: CreateBlogCategoryDto) {
        return this.service.createCategory(dto);
    }

    @AdminOnly()
    @Put('categories/:id')
    updateCategory(@Param('id') id: string, @Body() dto: UpdateBlogCategoryDto) {
        return this.service.updateCategory(id, dto);
    }

    @AdminOnly()
    @Delete('categories/:id')
    deleteCategory(@Param('id') id: string) {
        return this.service.deleteCategory(id);
    }

    // ====== POSTS ======
    /** Admin list: drafts included, optional ?status= filter. */
    @AdminOnly()
    @Get('admin/posts')
    adminListPosts(@Query() query: BlogPostQueryDto) {
        return this.service.listPosts(query, { includeDrafts: true });
    }

    @AdminOnly()
    @Get('admin/posts/:id')
    adminPostDetail(@Param('id') id: string) {
        return this.service.getPost(id, { includeDrafts: true });
    }

    /** Public: published posts only. */
    @Get('posts')
    listPosts(@Query() query: BlogPostQueryDto) {
        return this.service.listPosts(query);
    }

    @Get('posts/:id')
    postDetail(@Param('id') id: string) {
        return this.service.getPost(id);
    }

    @AdminOnly()
    @Post('posts')
    createPost(@Body() dto: CreateBlogPostDto) {
        return this.service.createPost(dto);
    }

    @AdminOnly()
    @Put('posts/:id')
    updatePost(@Param('id') id: string, @Body() dto: UpdateBlogPostDto) {
        return this.service.updatePost(id, dto);
    }

    @AdminOnly()
    @Delete('posts/:id')
    deletePost(@Param('id') id: string) {
        return this.service.deletePost(id);
    }
}
