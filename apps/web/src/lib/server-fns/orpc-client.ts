import type { ClientContext, ClientLink } from "@orpc/client";
import { createORPCClient } from "@orpc/client";
import type {
  AnyContractRouter,
  ContractRouterClient,
  InferContractRouterInputs,
} from "@orpc/contract";
import { OpenAPILink } from "@orpc/openapi-client/fetch";

import { apiFetch } from "@/lib/api-fetch";
import { tagProcedure } from "@/lib/orpc-procedure-tag";

import { fetchWithDeadline } from "./api-deadline";
import { apiRequestHeaders } from "./api-request-headers";
import { getApiUrl } from "./api-url";

function withProcedureTag<TContext extends ClientContext>(
  link: ClientLink<TContext>,
): ClientLink<TContext> {
  return {
    call: async (path, input, options) => {
      try {
        return await link.call(path, input, options);
      } catch (error) {
        tagProcedure(error, path);
        throw error;
      }
    },
  };
}

export function apiOrpcClient<TContract extends AnyContractRouter>(
  contract: TContract,
  cookie?: string,
  options?: { timeoutMs?: number },
): ContractRouterClient<TContract> {
  const link = new OpenAPILink(contract, {
    url: getApiUrl(),
    headers: () => apiRequestHeaders(cookie),
    fetch: (request, init) => fetchWithDeadline(request, init, "", options?.timeoutMs),
  });
  return createORPCClient(withProcedureTag(link));
}

/**
 * `url` must stay a function: reading `location` per-call (not at link-build time) keeps
 * building this client at module scope safe during SSR, where `location` is undefined.
 */
export function browserApiOrpcClient<TContract extends AnyContractRouter>(
  contract: TContract,
): ContractRouterClient<TContract> {
  const link = new OpenAPILink(contract, {
    url: () => globalThis.location.origin,
    fetch: (request, init) => apiFetch(request, init),
  });
  return createORPCClient(withProcedureTag(link));
}

export type ContractInput<
  TContract extends AnyContractRouter,
  TProcedure extends keyof InferContractRouterInputs<TContract>,
> = InferContractRouterInputs<TContract>[TProcedure];
