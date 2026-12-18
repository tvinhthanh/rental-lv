import { IsEmail, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class RegisterDto {
  @IsEmail()
  email!: string;

  @IsNotEmpty()
  @MinLength(6)
  password!: string;

  @IsNotEmpty()
  name?: string;
}

/**
 * Self sign-up of a customer: one DTO for the whole body. The old second @Body() CustomerDTO had no
 * validators, so forbidUnknownValues rejected every request.
 */
export class RegisterCustomerDto extends RegisterDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  fullName?: string;

  @IsNotEmpty()
  @IsString()
  @Matches(/^0\d{9}$/, { message: 'phone must be 10 digits starting with 0' })
  phone!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  address?: string;
}
