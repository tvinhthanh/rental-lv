import { ArgumentsHost, BadRequestException, Catch, ConflictException, ExceptionFilter, HttpException, NotFoundException } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { Prisma } from '@prisma/client';

/**
 * Maps Prisma errors that are really client errors to proper HTTP codes instead of 500:
 *   P2002 unique violation  → 409 (e.g. second invoice/contract/deposit for the same booking)
 *   P2025 record not found  → 404
 *   P2034 write conflict    → 409 (concurrent update of the same record; client may retry)
 *   P2023 malformed id      → 400 (e.g. /vehicles/abc: not a 24-hex ObjectId)
 *   P2014/P2003 relation    → 409 (record still referenced by others)
 */
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter extends BaseExceptionFilter implements ExceptionFilter {
    catch(err: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
        let mapped: HttpException | null = null;
        if (err.code === 'P2002') mapped = new ConflictException(`Duplicate value for ${(err.meta?.target as any) ?? 'unique field'}`);
        else if (err.code === 'P2025') mapped = new NotFoundException((err.meta?.cause as string) ?? 'Record not found');
        else if (err.code === 'P2034') mapped = new ConflictException('Concurrent update, please retry');
        else if (err.code === 'P2023') mapped = new BadRequestException('Invalid id');
        // Relation violations (e.g. deleting a record other records still point at) → 409, not 500.
        else if (err.code === 'P2014' || err.code === 'P2003') mapped = new ConflictException('Bản ghi đang được dữ liệu khác sử dụng, không thể xóa hoặc thay đổi liên kết');
        return super.catch(mapped ?? err, host);
    }
}
