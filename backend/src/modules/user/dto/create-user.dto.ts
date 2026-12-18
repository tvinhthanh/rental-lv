import { IsBoolean, IsEmail, IsIn, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { ROLES } from '@/common/access/access';

export class CreateUserDto {
    @IsEmail()
    email!: string;

    @IsNotEmpty()
    @MinLength(6)
    password!: string;

    @IsOptional()
    @IsString()
    @MaxLength(100)
    name?: string;

    @IsOptional()
    @IsIn(ROLES)
    role?: string;

    @IsOptional()
    @IsBoolean()
    isActive?: boolean;

    /** Used for the customer profile created with a CUSTOMER account. */
    @IsOptional()
    @IsString()
    @Matches(/^0\d{9}$/, { message: 'phone must be 10 digits starting with 0' })
    phone?: string;
}
