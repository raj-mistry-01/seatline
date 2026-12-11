import { Module } from '@nestjs/common';
import { IdentityDatabase } from './identity.database';

@Module({ providers: [IdentityDatabase] })
export class AppModule {}
