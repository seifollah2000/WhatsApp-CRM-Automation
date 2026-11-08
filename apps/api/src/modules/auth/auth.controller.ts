import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  acceptInvitationSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
  type AcceptInvitationInput,
  type ChangePasswordInput,
  type ForgotPasswordInput,
  type LoginInput,
  type RegisterInput,
  type ResetPasswordInput,
} from '@wa-crm/validation';
import { AuthService, type RequestMeta } from './auth.service';
import { ApiException } from '../../common/errors/api.exception';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { NoTenant, Public, RateLimit } from '../../common/decorators/metadata.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { EncryptionService } from '../../infrastructure/crypto/encryption.service';
import { env } from '../../config/env';
import type { AuthContext, AuthenticatedRequest } from '../../common/types/authenticated-request';

export const REFRESH_COOKIE = 'wa_refresh';
export const CSRF_COOKIE = 'wa_csrf';

const COOKIE_PATH = `/${env.API_PREFIX}/auth`;

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly encryption: EncryptionService,
  ) {}

  @Public()
  @NoTenant()
  @RateLimit({ points: 10, windowSeconds: 60, scope: 'auth-register' })
  @Post('register')
  @HttpCode(201)
  @ApiOperation({ summary: 'Register a user and create their first workspace' })
  async register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterInput,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.register(body, this.meta(request));
    this.setAuthCookies(response, result.refreshToken, result.refreshTokenExpiresIn);
    return result.session;
  }

  @Public()
  @NoTenant()
  @RateLimit({ points: 15, windowSeconds: 60, scope: 'auth-login' })
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Authenticate with email and password' })
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.login(body, this.meta(request));
    this.setAuthCookies(response, result.refreshToken, result.refreshTokenExpiresIn);
    return result.session;
  }

  @Public()
  @NoTenant()
  @RateLimit({ points: 60, windowSeconds: 60, scope: 'auth-refresh' })
  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Rotate the refresh token and issue a new access token' })
  async refresh(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.assertCsrf(request);
    const rawToken = request.cookies?.[REFRESH_COOKIE] as string | undefined;
    const result = await this.authService.refresh(rawToken, this.meta(request));
    this.setAuthCookies(response, result.refreshToken, result.refreshTokenExpiresIn);
    return result.session;
  }

  @Public()
  @NoTenant()
  @RateLimit({ points: 30, windowSeconds: 60, scope: 'auth-logout' })
  @Post('logout')
  @HttpCode(200)
  @ApiOperation({ summary: 'Revoke the current refresh session' })
  async logout(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.assertCsrf(request);
    const rawToken = request.cookies?.[REFRESH_COOKIE] as string | undefined;
    await this.authService.logout(rawToken, this.meta(request));
    this.clearAuthCookies(response);
    return { success: true };
  }

  @Public()
  @NoTenant()
  @RateLimit({ points: 3, windowSeconds: 900, scope: 'auth-forgot' })
  @Post('forgot-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Request a password reset link' })
  async forgotPassword(
    @Body(new ZodValidationPipe(forgotPasswordSchema)) body: ForgotPasswordInput,
    @Req() request: AuthenticatedRequest,
  ) {
    await this.authService.forgotPassword(body, this.meta(request));
    return {
      success: true,
      message: 'If an account exists for that email, a reset link has been sent.',
    };
  }

  @Public()
  @NoTenant()
  @RateLimit({ points: 10, windowSeconds: 900, scope: 'auth-reset' })
  @Post('reset-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reset a password using a single-use token' })
  async resetPassword(
    @Body(new ZodValidationPipe(resetPasswordSchema)) body: ResetPasswordInput,
    @Req() request: AuthenticatedRequest,
  ) {
    await this.authService.resetPassword(body, this.meta(request));
    return { success: true };
  }

  @Public()
  @NoTenant()
  @RateLimit({ points: 10, windowSeconds: 900, scope: 'auth-verify' })
  @Post('verify-email')
  @HttpCode(200)
  @ApiOperation({ summary: 'Verify an email address' })
  async verifyEmail(
    @Body(new ZodValidationPipe(verifyEmailSchema)) body: { token: string },
    @Req() request: AuthenticatedRequest,
  ) {
    await this.authService.verifyEmail(body.token, this.meta(request));
    return { success: true };
  }

  @ApiBearerAuth()
  @NoTenant()
  @RateLimit({ points: 3, windowSeconds: 3600, scope: 'auth-resend' })
  @Post('resend-verification')
  @HttpCode(200)
  @ApiOperation({ summary: 'Resend the email verification link' })
  async resendVerification(@CurrentUser() user: AuthContext) {
    await this.authService.resendVerification(user.userId);
    return { success: true };
  }

  @Public()
  @NoTenant()
  @RateLimit({ points: 10, windowSeconds: 900, scope: 'auth-invite' })
  @Post('accept-invitation')
  @HttpCode(200)
  @ApiOperation({ summary: 'Accept a team invitation and create a session' })
  async acceptInvitation(
    @Body(new ZodValidationPipe(acceptInvitationSchema)) body: AcceptInvitationInput,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.acceptInvitation(
      body.token,
      body.name,
      body.password,
      this.meta(request),
    );
    this.setAuthCookies(response, result.refreshToken, result.refreshTokenExpiresIn);
    return result.session;
  }

  @ApiBearerAuth()
  @NoTenant()
  @Get('me')
  @ApiOperation({ summary: 'Return the current user, memberships and permissions' })
  async me(@CurrentUser() user: AuthContext, @Req() request: AuthenticatedRequest) {
    const header = request.headers['x-tenant-id'];
    const tenantId = Array.isArray(header) ? header[0] : header;
    return this.authService.getMe(user.userId, tenantId);
  }

  @ApiBearerAuth()
  @NoTenant()
  @Get('tenants')
  @ApiOperation({ summary: 'List workspaces for the current user' })
  async tenants(@CurrentUser() user: AuthContext) {
    return this.authService.listTenants(user.userId);
  }

  @ApiBearerAuth()
  @NoTenant()
  @Get('sessions')
  @ApiOperation({ summary: 'List active sessions for the current user' })
  async sessions(@CurrentUser() user: AuthContext) {
    return this.authService.listSessions(user.userId, user.sessionId);
  }

  @ApiBearerAuth()
  @NoTenant()
  @Delete('sessions/:id')
  @ApiOperation({ summary: 'Revoke one session' })
  async revokeSession(@CurrentUser() user: AuthContext, @Param('id') id: string) {
    await this.authService.revokeSession(user.userId, id);
    return { success: true };
  }

  @ApiBearerAuth()
  @NoTenant()
  @Post('sessions/revoke-others')
  @HttpCode(200)
  @ApiOperation({ summary: 'Revoke all sessions except the current one' })
  async revokeOtherSessions(@CurrentUser() user: AuthContext) {
    await this.authService.revokeAllOtherSessions(user.userId, user.sessionId);
    return { success: true };
  }

  @ApiBearerAuth()
  @NoTenant()
  @Post('change-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Change the current user password' })
  async changePassword(
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(changePasswordSchema)) body: ChangePasswordInput,
    @Req() request: AuthenticatedRequest,
  ) {
    await this.authService.changePassword(
      user.userId,
      body.currentPassword,
      body.newPassword,
      user.sessionId,
      this.meta(request),
    );
    return { success: true };
  }

  private meta(request: AuthenticatedRequest): RequestMeta {
    return {
      ip: request.ip,
      userAgent: request.headers['user-agent'],
    };
  }

  private assertCsrf(request: AuthenticatedRequest): void {
    const cookieValue = request.cookies?.[CSRF_COOKIE] as string | undefined;
    const headerValue = request.headers['x-csrf-token'];
    const header = Array.isArray(headerValue) ? headerValue[0] : headerValue;
    if (!cookieValue || !header || !this.encryption.safeEqual(cookieValue, header)) {
      throw new ApiException('TOKEN_INVALID', 'Missing or invalid CSRF token', 403);
    }
  }

  private setAuthCookies(response: Response, refreshToken: string, maxAgeSeconds: number): void {
    response.cookie(REFRESH_COOKIE, refreshToken, {
      httpOnly: true,
      secure: env.COOKIE_SECURE,
      sameSite: env.COOKIE_SAME_SITE,
      domain: env.COOKIE_DOMAIN,
      path: COOKIE_PATH,
      maxAge: maxAgeSeconds * 1000,
    });
    response.cookie(CSRF_COOKIE, this.encryption.randomToken(24), {
      httpOnly: false,
      secure: env.COOKIE_SECURE,
      sameSite: env.COOKIE_SAME_SITE,
      domain: env.COOKIE_DOMAIN,
      path: '/',
      maxAge: maxAgeSeconds * 1000,
    });
  }

  private clearAuthCookies(response: Response): void {
    const base = {
      secure: env.COOKIE_SECURE,
      sameSite: env.COOKIE_SAME_SITE,
      domain: env.COOKIE_DOMAIN,
    } as const;
    response.clearCookie(REFRESH_COOKIE, { ...base, path: COOKIE_PATH });
    response.clearCookie(CSRF_COOKIE, { ...base, path: '/' });
  }
}
