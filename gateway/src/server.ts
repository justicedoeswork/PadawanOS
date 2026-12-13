import { createAgentMcpRouter } from './agentMcp.js';
import { createSessionToken } from './session.js';
import { SESSION_COOKIE_NAME } from './cookies.js';
import { readInsuranceMcp } from './insuranceMcpRead.js';
import {createFinanceRouter} from './financeRoutes.js';
import { createAcculynxRouter } from './acculynxRoutes.js';
import { createCallOwnerRouter } from './callOwnerRoutes.js';
import { createInsuranceAttentionRouter } from './insuranceAttentionRoutes.js';
import { createInsuranceReportRouter } from './insuranceReportRoutes.js';
import { createInsuranceDraftRouter } from './insuranceDraftRoutes.js';
import { createManagerLanguageRouter } from './managerLanguageRoutes.js';
import { createManagerVoiceRouter } from './managerVoiceRoutes.js';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { config, marketingAgentActor } from './config.js';
import { createAuthRouter } from './auth.js';
import { createHealthRouter } from './health.js';
import { createAcpApiFallbackRouter } from './acpApiFallback.js';
import { createMarketingRouter } from './marketingRoutes.js';
import { createCommunicationsRouter } from './communicationsRoutes.js';
import { createManagerRouter } from './managerRoutes.js';
import { createManagerApiClient } from './managerApiClient.js';
import { PushDispatcher } from './pushDispatcher.js';
import { createStaticSiteRouter } from './staticSite.js';
import { attachAcpProxy, type AcpProxyHandle } from './acpProxy.js';
import { assertProductionConfigIsValid } from './configValidation.js';
import { logError, logInfo } from './log.js';
import type { MarketingAgentClient } from './marketingAgentClient.js';
import type { CommunicationsAgentClient } from './communicationsAgentClient.js';
import type { ManagerApiClient } from './managerApiClient.js';

export interface GatewayOverrides {
  mcpClients?: string | null;
  financeAgentBaseUrl?: string | null;
  financeReadKey?: string | null;
  financeReviewKey?: string | null;
  financeReviewedSnapshot?: string | null;
  financeRefreshKey?: string | null;
  financeFetch?: typeof fetch;
  acculynxApiKey?: string | null;
  acculynxFetch?: typeof fetch;
  port?: number;
  distDir?: string;
  sessionSecret?: string | null;
  gatewayPassword?: string | null;
  gatewayPasswordHash?: string | null;
  allowedOrigins?: string[];
  insuranceAgentAcpUrl?: string | null;
  acpGatewayServiceKey?: string | null;
  allowedUserId?: string | null;
  allowedRealmId?: string | null;
  isProduction?: boolean;
  maxConnections?: number;
  marketingAgentBaseUrl?: string | null;
  marketingAgentApiKey?: string | null;
  marketingAgentActor?: string | null;
  marketingAgentTimeoutMs?: number;
  /** Test seam: an already-built Marketing Agent client, so a test never needs a real upstream or a real key. */
  marketingAgentClient?: MarketingAgentClient;
  communicationsAgentBaseUrl?: string | null;
  communicationsApiReadKey?: string | null;
  communicationsOwnerWriteKey?: string | null;
  communicationsAgentTimeoutMs?: number;
  /** Test seam for the read-only Communications bridge. */
  communicationsAgentClient?: CommunicationsAgentClient;
  managerLanguageApiKey?: string | null;
  managerLanguageModel?: string | null;
  managerLanguageFetch?: typeof fetch;
  insuranceReportFetch?: typeof fetch;
  insuranceDraftFetch?: typeof fetch;
  managerApiUrl?: string | null;
  managerServiceKey?: string | null;
  managerTimeoutMs?: number;
  managerApiClient?: ManagerApiClient;
  vapidPublicKey?: string | null;
  vapidPrivateKey?: string | null;
  vapidSubject?: string | null;
  pushDispatchIntervalMs?: number;
}

export interface GatewayInstance {
  app: express.Express;
  server: http.Server;
  acpProxy: AcpProxyHandle | null;
  listen(): Promise<{ port: number }>;
  close(): Promise<void>;
}

/**
 * Builds (but does not start) one gateway instance. Every field that
 * matters for auth/security is resolved here from an explicit
 * override falling back to the real environment config -- tests
 * always pass overrides, so they never touch process.env or spawn a
 * subprocess to exercise a different configuration. See
 * tests/helpers/testGateway.ts.
 */
export function createGatewayServer(overrides: GatewayOverrides = {}): GatewayInstance {
  const sessionSecret = overrides.sessionSecret ?? config.sessionSigningSecret;
  const gatewayPassword = overrides.gatewayPassword ?? config.gatewayPassword;
  const gatewayPasswordHash = overrides.gatewayPasswordHash ?? config.gatewayPasswordHash;
  const allowedOrigins = overrides.allowedOrigins ?? config.allowedOrigins;
  const isProduction = overrides.isProduction ?? config.isProduction;
  const distDir = overrides.distDir ?? path.resolve(process.cwd(), '..', config.distDirName);

  const marketingBaseUrl = overrides.marketingAgentBaseUrl ?? config.marketingAgentBaseUrl;
  const marketingApiKey = overrides.marketingAgentApiKey ?? config.marketingAgentApiKey;
  const marketingActor = overrides.marketingAgentActor ?? marketingAgentActor();
  const communicationsBaseUrl = overrides.communicationsAgentBaseUrl ?? config.communicationsAgentBaseUrl;
  const communicationsReadKey = overrides.communicationsApiReadKey ?? config.communicationsApiReadKey;
  const managerApiUrl = overrides.managerApiUrl ?? config.managerApiUrl;
  const managerServiceKey = overrides.managerServiceKey ?? config.managerServiceKey;
  const vapidPublicKey = overrides.vapidPublicKey ?? config.vapidPublicKey;
  const vapidPrivateKey = overrides.vapidPrivateKey ?? config.vapidPrivateKey;
  const vapidSubject = overrides.vapidSubject ?? config.vapidSubject;

  const acpUpstreamUrl = overrides.insuranceAgentAcpUrl ?? config.insuranceAgentAcpUrl;
  const serviceKey = overrides.acpGatewayServiceKey ?? config.acpGatewayServiceKey;
  const userId = overrides.allowedUserId ?? config.allowedUserId;
  const realmId = overrides.allowedRealmId ?? config.allowedRealmId;

  // Production-only startup gate: refuses to start rather than merely
  // logging when required config is missing or too weak. Skipped
  // entirely outside production, so the throwaway secrets and
  // ws://127.0.0.1 upstream URL every test and `pnpm dev` run relies
  // on are unaffected -- see configValidation.ts.
  if (isProduction) {
    assertProductionConfigIsValid({
      gatewayPassword,
      gatewayPasswordHash,
      sessionSecret,
      acpGatewayServiceKey: serviceKey,
      allowedOrigins,
      insuranceAgentAcpUrl: acpUpstreamUrl,
      allowedUserId: userId,
      allowedRealmId: realmId,
      marketingAgentBaseUrl: marketingBaseUrl,
      marketingAgentApiKey: marketingApiKey,
      communicationsAgentBaseUrl: communicationsBaseUrl,
      communicationsApiReadKey: communicationsReadKey,
      managerApiUrl,
      managerServiceKey
    });
  }

  if (!sessionSecret) {
    logError('JUSTICEOS_SESSION_SECRET is not set -- login/session routes will refuse to work.');
  } else if (!gatewayPassword && !gatewayPasswordHash) {
    logError('Neither JUSTICEOS_GATEWAY_PASSWORD nor JUSTICEOS_GATEWAY_PASSWORD_HASH is set -- login will always fail.');
  }

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json());

  // Ahead of everything else: a health check must answer even when
  // session/ACP config is entirely missing (e.g. before secrets are
  // set on a freshly-provisioned machine), and must never depend on
  // config it isn't allowed to reveal.
  app.use(createHealthRouter());
  // Only the server builds this loopback URL and cookie. Tool input never controls
  // the destination, credentials or method. Existing route validation remains in force.
  const loopback = () => {
    const address = server.address();
    if (!address || typeof address === 'string' || !sessionSecret) throw Error('MCP_NOT_READY');
    return { base: `http://127.0.0.1:${address.port}`, cookie: `${SESSION_COOKIE_NAME}=${createSessionToken(sessionSecret)}` };
  };
  app.use(createAgentMcpRouter({ sessionSecret, allowedOrigins,
    clients: overrides.mcpClients !== undefined ? overrides.mcpClients : config.mcpClients,
    insuranceRead: async(question) => {
      const {base,cookie} = loopback();
      return {answer: await readInsuranceMcp(question, base, cookie, allowedOrigins[0] ?? '')};
    },
    read: async({path,body}) => {
      const {base,cookie}=loopback();
      const response=await fetch(base+path,{method:body===undefined?'GET':'POST',redirect:'error',
        headers:{cookie,accept:'application/json','content-type':'application/json'},
        ...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(25000)});
      if(!response.ok){await response.body?.cancel();throw Error('SOURCE_UNAVAILABLE');}
      const reader=response.body?.getReader();if(!reader)throw Error('MISSING_BODY');
      let bytes=0;const chunks:Uint8Array[]=[];
      try{for(;;){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>512000)throw Error('RESPONSE_TOO_LARGE');chunks.push(part.value);}}finally{await reader.cancel();}
      const raw=Buffer.concat(chunks).toString();
      if(raw.includes(cookie)||raw.includes(sessionSecret!))throw Error('UNSAFE_RESPONSE');
      return JSON.parse(raw) as unknown;
    }
  }));
  app.use(createFinanceRouter({sessionSecret,allowedOrigins,
    baseUrl:overrides.financeAgentBaseUrl !== undefined ? overrides.financeAgentBaseUrl : config.financeAgentBaseUrl,
    readKey:overrides.financeReadKey !== undefined ? overrides.financeReadKey : config.financeReadKey,
    reviewedSnapshot:overrides.financeReviewedSnapshot !== undefined ? overrides.financeReviewedSnapshot : config.financeReviewedSnapshot,
    reviewKey:overrides.financeReviewKey !== undefined ? overrides.financeReviewKey : config.financeReviewKey,
    refreshKey:overrides.financeRefreshKey !== undefined ? overrides.financeRefreshKey : config.financeRefreshKey,
    ...(overrides.financeFetch?{fetchImpl:overrides.financeFetch}:{})}));
  app.use(createAcculynxRouter({
    sessionSecret,
    apiKey: overrides.acculynxApiKey !== undefined ? overrides.acculynxApiKey : config.acculynxApiKey,
    ...(overrides.acculynxFetch ? { fetchImpl: overrides.acculynxFetch } : {})
  }));

  app.use(
    createAuthRouter({
      sessionSecret,
      gatewayPassword,
      gatewayPasswordHash,
      isProduction
    })
  );

  // Before the /acp fallback and the SPA catch-all: JusticeOS's
  // authenticated bridge to the Marketing Agent. Registering it
  // unconditionally (even with no upstream configured) is deliberate --
  // an unconfigured integration must answer a clear JSON error, not
  // fall through to index.html. A missing/unreachable Marketing Agent
  // never affects login or ACP chat.
  app.use(
    createMarketingRouter({
      sessionSecret,
      baseUrl: marketingBaseUrl,
      apiKey: marketingApiKey,
      actor: marketingActor,
      ...(overrides.marketingAgentTimeoutMs !== undefined ? { timeoutMs: overrides.marketingAgentTimeoutMs } : {}),
      ...(overrides.marketingAgentClient ? { client: overrides.marketingAgentClient } : {})
    })
  );

  // Read-only Communications Agent bridge. It is independent from ACP and
  // Marketing: an unavailable/unconfigured Communications Agent never
  // affects login, the SPA, or the Insurance Agent chat connection.
  app.use(
    createCommunicationsRouter({
      sessionSecret,
      baseUrl: communicationsBaseUrl,
      readKey: communicationsReadKey,
      ...(overrides.communicationsAgentTimeoutMs !== undefined ? { timeoutMs: overrides.communicationsAgentTimeoutMs } : {}),
      ...(overrides.communicationsAgentClient ? { client: overrides.communicationsAgentClient } : {})
    })
  );

  app.use(createCallOwnerRouter({sessionSecret,allowedOrigins,baseUrl:communicationsBaseUrl,readKey:communicationsReadKey,
    writeKey:overrides.communicationsOwnerWriteKey ?? config.communicationsOwnerWriteKey,
    ...(overrides.communicationsAgentClient?{client:overrides.communicationsAgentClient}:{})}));

  app.use(createManagerVoiceRouter({sessionSecret,allowedOrigins,
    apiKey:overrides.managerLanguageApiKey ?? config.managerLanguageApiKey,
    ...(overrides.managerLanguageFetch?{fetchImpl:overrides.managerLanguageFetch}:{})}));
  app.use(createInsuranceAttentionRouter({sessionSecret,acpUrl:acpUpstreamUrl,serviceKey,userId,realmId}));
  app.use(createInsuranceReportRouter({sessionSecret,allowedOrigins,acpUrl:acpUpstreamUrl,serviceKey,userId,realmId,
    ...(overrides.insuranceReportFetch?{fetchImpl:overrides.insuranceReportFetch}:{})}));
  app.use(createInsuranceDraftRouter({sessionSecret,allowedOrigins,acpUrl:acpUpstreamUrl,serviceKey,userId,realmId,
    ...(overrides.insuranceDraftFetch?{fetchImpl:overrides.insuranceDraftFetch}:{})}));
  app.use(createManagerLanguageRouter({sessionSecret,allowedOrigins,
    apiKey:overrides.managerLanguageApiKey ?? config.managerLanguageApiKey,
    model:overrides.managerLanguageModel ?? config.managerLanguageModel,
    ...(overrides.managerLanguageFetch?{fetchImpl:overrides.managerLanguageFetch}:{})}));

  const managerClient =
    overrides.managerApiClient ??
    (managerApiUrl && managerServiceKey
      ? createManagerApiClient({
          baseUrl: managerApiUrl,
          serviceKey: managerServiceKey,
          ...(overrides.managerTimeoutMs !== undefined ? { timeoutMs: overrides.managerTimeoutMs } : {})
        })
      : null);

  app.use(
    createManagerRouter({
      sessionSecret,
      baseUrl: managerApiUrl,
      serviceKey: managerServiceKey,
      userId,
      vapidPublicKey,
      ...(overrides.managerTimeoutMs !== undefined ? { timeoutMs: overrides.managerTimeoutMs } : {}),
      ...(managerClient ? { client: managerClient } : {})
    })
  );

  const pushDispatcher =
    managerClient && userId && vapidPublicKey && vapidPrivateKey && vapidSubject
      ? new PushDispatcher({
          manager: managerClient,
          userId,
          publicKey: vapidPublicKey,
          privateKey: vapidPrivateKey,
          subject: vapidSubject,
          intervalMs: overrides.pushDispatchIntervalMs ?? config.pushDispatchIntervalMs
        })
      : null;

  const server = http.createServer(app);

  let acpProxy: AcpProxyHandle | null = null;

  if (sessionSecret && acpUpstreamUrl && serviceKey && userId && realmId) {
    acpProxy = attachAcpProxy(server, {
      sessionSecret,
      allowedOrigins,
      insuranceAgentAcpUrl: acpUpstreamUrl,
      acpGatewayServiceKey: serviceKey,
      allowedUserId: userId,
      allowedRealmId: realmId,
      ...(overrides.maxConnections !== undefined ? { maxConnections: overrides.maxConnections } : {})
    });
  } else {
    logError(
      'ACP proxy is not configured (missing session secret, upstream URL, service key, or allowed user/realm) -- /acp/insurance will not be available.'
    );
  }

  // After the real /acp/* routes but before the SPA fallback: anything
  // under /acp/ that isn't a WebSocket upgrade or a route the auth
  // router handled (wrong method, unknown path) gets an API-shaped
  // 404/405 here instead of falling through to index.html.
  app.use(createAcpApiFallbackRouter());

  // Static site last -- its GET '*' fallback must never shadow the API/ACP routes above.
  app.use(createStaticSiteRouter(distDir));

  return {
    app,
    server,
    acpProxy,
    listen(): Promise<{ port: number }> {
      const port = overrides.port ?? config.port;

      return new Promise((resolve) => {
        server.listen(port, '0.0.0.0', () => {
          const boundPort = (server.address() as { port: number }).port;
          logInfo(`JusticeOS gateway listening on port ${boundPort}`);
          pushDispatcher?.start();
          resolve({ port: boundPort });
        });
      });
    },
    close(): Promise<void> {
      acpProxy?.closeAll();
      pushDispatcher?.stop();

      return new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
  };
}
