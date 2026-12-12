import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AdminInvitationController } from './controllers/admin-invitation.controller';
import { AccountController } from './controllers/account.controller';
import { LoginController } from './controllers/login.controller';
import { RegistrationController } from './controllers/registration.controller';
import { IdentityDatabase } from './identity.database';
import { AccessTokenService } from './services/access-token.service';
import { AccountService } from './services/account.service';
import { AdminInvitationService } from './services/admin-invitation.service';
import { InvitationMailer } from './services/invitation-mailer.service';
import { LoginService } from './services/login.service';
import { RegistrationService } from './services/registration.service';

@Module({
  imports: [JwtModule.register({})],
  controllers: [RegistrationController, LoginController, AdminInvitationController, AccountController],
  providers: [
    IdentityDatabase,
    RegistrationService,
    LoginService,
    AccessTokenService,
    AccountService,
    AdminInvitationService,
    InvitationMailer,
  ],
})
export class AppModule {}
