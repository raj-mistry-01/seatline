import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { LoginController } from './controllers/login.controller';
import { RegistrationController } from './controllers/registration.controller';
import { IdentityDatabase } from './identity.database';
import { AccessTokenService } from './services/access-token.service';
import { LoginService } from './services/login.service';
import { RegistrationService } from './services/registration.service';

@Module({
  imports: [JwtModule.register({})],
  controllers: [RegistrationController, LoginController],
  providers: [IdentityDatabase, RegistrationService, LoginService, AccessTokenService],
})
export class AppModule {}
