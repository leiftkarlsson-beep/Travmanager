declare namespace Cloudflare {
  interface Env {
    BANGZ_EXTERNAL_DEPLOYMENT?: string;
    BANGZ_GATEWAY_SECRET?: string;
    CF_ACCESS_TEAM_DOMAIN?: string;
    CF_ACCESS_AUD?: string;
    TM_QUICKPAY_PRIVATE_KEY?: string;
    TM_QUICKPAY_ACCOUNT_ID?: string;
    TM_QUICKPAY_MERCHANT_ID?: string;
    TM_QUICKPAY_API_KEY?: string;

    ASSETS?: { fetch(request: Request): Promise<Response> };
    DB?: D1Database;
    APP_PASSWORD_PEPPER?: string;
    TM_ADMIN_EMAIL?: string;
    TM_MAIL_TEST_RECIPIENT?: string;
    TM_TEST_MODE?: string;
    TM_SWISH_NUMBER?: string;
    QUICKPAY_API_KEY?: string;
    QUICKPAY_MERCHANT_ID?: string;
    RESEND_API_KEY?: string;
    RESEND_SEND_API_KEY?: string;
    RESEND_MAILBOX_READ_KEY?: string;
    RESEND_ADMIN_FROM?: string;
    RESEND_ADMIN_INBOUND?: string;
    TM_MAIL_FROM?: string;
    CONTACT_FROM_EMAIL?: string;
    TM_BASE_URL?: string;
    TM_MAINTENANCE_SECRET?: string;
    BUCKET?: R2Bucket;
    OPENAI_API_KEY?: string;
  }
}
