import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

// PNG/JPEG drawn on the signing pad, as a data URL. ~400 KB is far more than a signature needs.
const SIGNATURE = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/;

export class SignContractDto {
    @Matches(SIGNATURE, { message: 'Chữ ký khách hàng không hợp lệ' })
    @MaxLength(400_000)
    customerSignature!: string;

    @Matches(SIGNATURE, { message: 'Chữ ký nhân viên không hợp lệ' })
    @MaxLength(400_000)
    employeeSignature!: string;

    /** Name printed under the Party A signature. */
    @IsString()
    @IsNotEmpty()
    @MaxLength(120)
    signedBy!: string;
}
