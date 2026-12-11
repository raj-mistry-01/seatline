import { Module } from '@nestjs/common';
import { IdentityDatabase } from './identity.database';
import { RegistrationController } from './registration/registration.controller';
import { RegistrationService } from './registration/registration.service';

@Module({
  controllers: [RegistrationController],
  providers: [IdentityDatabase, RegistrationService],
})
export class AppModule {}
