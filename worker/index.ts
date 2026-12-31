import {verifyPayment} from "../app/billing";
import {quickpayWebhook,externalGateway} from "./quickpay-webhook.mjs";
import {verifyAccess,identityRequest} from "./access-identity.mjs";
import {resendWebhook} from "./resend-webhook.mjs";
import handler from "vinext/server/fetch-handler";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";

const worker = {
  async fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    if(new URL(request.url).pathname==="/api/webhooks/resend")return resendWebhook(request,env,"travmanager@inbound.bangz.se");
    if(new URL(request.url).pathname==="/api/webhooks/quickpay")return quickpayWebhook(request,env,"TM",async (order:any)=>{const db=env.DB;if(!db)throw new Error("database_binding_missing");const o=await db.prepare("SELECT * FROM tm_orders WHERE id=? AND status='pending' AND mode='live'").bind(order.ref).first();if(o)await verifyPayment(db,o);});
    if(env.BANGZ_EXTERNAL_DEPLOYMENT==="true" && (env.CF_ACCESS_TEAM_DOMAIN || env.CF_ACCESS_AUD)){
      const identity=await verifyAccess(request.headers.get("Cf-Access-Jwt-Assertion"),env);
      if(!identity)return Response.json({error:"access_identity_required"},{status:403,headers:{"Cache-Control":"no-store"}});
      request=identityRequest(request,identity);
    }else{
      const deny=await externalGateway(request,env);if(deny)return deny;
    }
    // Worker-first routing requires explicitly serving client bundles after authentication.
    const pathname = new URL(request.url).pathname;
    if ((request.method === "GET" || request.method === "HEAD") && pathname.startsWith("/_next/static/") && env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    return runWithConnectorBinding(binding, () => handler.fetch(request, env, ctx));
  },
};

export default worker;
